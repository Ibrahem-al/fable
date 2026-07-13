/**
 * Vault path helpers — core utility (scaffold: DONE, do not rewrite).
 *
 * Invariants (see types.ts header): vault paths are vault-relative, use '/',
 * have no leading or trailing slash, and '' means the vault root.
 * NEVER put OS-specific paths ('\\', drive letters) into core state.
 */

export function normalizePath(path: string): string {
  let p = path.replace(/\\/g, '/');
  p = p.replace(/\/{2,}/g, '/');
  while (p.startsWith('./')) p = p.slice(2);
  if (p.startsWith('/')) p = p.slice(1);
  if (p.endsWith('/')) p = p.slice(0, -1);
  if (p === '.') p = '';
  return p;
}

export function joinPath(...parts: string[]): string {
  return normalizePath(parts.filter((s) => s.length > 0).join('/'));
}

/** Parent folder path; '' for items at root; null for the root itself. */
export function parentPath(path: string): string | null {
  const p = normalizePath(path);
  if (p === '') return null;
  const idx = p.lastIndexOf('/');
  return idx === -1 ? '' : p.slice(0, idx);
}

/** Final segment: "a/b/C.md" -> "C.md"; folder path -> folder name. */
export function pathName(path: string): string {
  const p = normalizePath(path);
  const idx = p.lastIndexOf('/');
  return idx === -1 ? p : p.slice(idx + 1);
}

/** Lower-cased extension without dot ('' when none). */
export function pathExtension(path: string): string {
  const name = pathName(path);
  const idx = name.lastIndexOf('.');
  return idx <= 0 ? '' : name.slice(idx + 1).toLowerCase();
}

/** File name without its extension. */
export function pathBasename(path: string): string {
  const name = pathName(path);
  const idx = name.lastIndexOf('.');
  return idx <= 0 ? name : name.slice(0, idx);
}

export function isMarkdownPath(path: string): boolean {
  return pathExtension(path) === 'md';
}

/** Case-insensitive path equality (Windows-safe resolution rule). */
export function pathEqualsCI(a: string, b: string): boolean {
  return normalizePath(a).toLowerCase() === normalizePath(b).toLowerCase();
}

/** All ancestor folder paths of a path, outermost first (excludes root ''). */
export function ancestorFolders(path: string): string[] {
  const p = normalizePath(path);
  const out: string[] = [];
  let idx = p.indexOf('/');
  while (idx !== -1) {
    out.push(p.slice(0, idx));
    idx = p.indexOf('/', idx + 1);
  }
  return out;
}

/** True when `path` is inside folder `folder` (or equals it). */
export function isInsideFolder(path: string, folder: string): boolean {
  const p = normalizePath(path).toLowerCase();
  const f = normalizePath(folder).toLowerCase();
  if (f === '') return true;
  return p === f || p.startsWith(f + '/');
}
