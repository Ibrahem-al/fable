/**
 * CSS snippets — OWNER: W5e settings-theming.
 *
 * Lists / reads / creates `<configDir>/snippets/*.css` through the vault
 * adapter, and computes the ORDERED set of <style> descriptors to inject
 * (pure — unit-tested in the node env). The actual DOM injection lives in
 * theme-loader.ts; this file stays import-safe for tests (no `document`).
 */
import type { App } from '@/core/types';
import { joinPath, pathExtension, pathName } from '@/core/paths';

export interface StyleDescriptor {
  name: string;
  css: string;
}

/** Snippet folder, honoring a non-default config dir (spec: user-configurable). */
export function snippetsDir(app: App): string {
  return joinPath(app.vault.configDir, 'snippets');
}

/** Theme folder (`<configDir>/themes`). */
export function themesDir(app: App): string {
  return joinPath(app.vault.configDir, 'themes');
}

function stripCss(fileName: string): string {
  return fileName.replace(/\.css$/i, '');
}

/** List snippet names (without `.css`), sorted; tolerant of a missing folder. */
export async function listSnippetNames(app: App): Promise<string[]> {
  try {
    const listing = await app.vault.adapter.list(snippetsDir(app), true);
    return listing.files
      .filter((p) => pathExtension(p) === 'css')
      .map((p) => stripCss(pathName(p)))
      .sort((a, b) => a.localeCompare(b));
  } catch {
    return [];
  }
}

export async function readSnippet(app: App, name: string): Promise<string> {
  return app.vault.adapter.read(joinPath(snippetsDir(app), `${name}.css`));
}

/**
 * Create a new snippet file. Never overwrites: if the base name is taken it
 * appends " N". Returns the final name. (In a pure web build there is no OS
 * "open snippets folder", so this is the honest web-native way to add one.)
 */
export async function createSnippet(app: App, baseName: string, css: string): Promise<string> {
  const taken = new Set((await listSnippetNames(app)).map((n) => n.toLowerCase()));
  let name = baseName;
  let n = 1;
  while (taken.has(name.toLowerCase())) name = `${baseName} ${++n}`;
  await app.vault.adapter.write(joinPath(snippetsDir(app), `${name}.css`), css);
  return name;
}

/** Installed theme folder names (each dir is expected to hold a theme.css). */
export async function listThemeNames(app: App): Promise<string[]> {
  try {
    const listing = await app.vault.adapter.list(themesDir(app), true);
    return listing.folders
      .map((p) => pathName(p))
      .filter((n) => n.length > 0)
      .sort((a, b) => a.localeCompare(b));
  } catch {
    return [];
  }
}

export async function readTheme(app: App, name: string): Promise<string> {
  return app.vault.adapter.read(joinPath(themesDir(app), name, 'theme.css'));
}

/**
 * PURE — compute the ordered <style> descriptors to inject. Order follows
 * `enabled` (the load order: later snippets win the cascade). Only snippets
 * that are enabled AND present in `contents` are included, each exactly once.
 */
export function computeSnippetStyles(
  enabled: readonly string[],
  contents: ReadonlyMap<string, string>,
): StyleDescriptor[] {
  const out: StyleDescriptor[] = [];
  const seen = new Set<string>();
  for (const name of enabled) {
    if (seen.has(name)) continue;
    seen.add(name);
    const css = contents.get(name);
    if (css === undefined) continue;
    out.push({ name, css });
  }
  return out;
}

/** PURE — toggle a snippet on/off, preserving load order (append when enabling). */
export function toggleSnippet(enabled: readonly string[], name: string, on: boolean): string[] {
  const without = enabled.filter((n) => n !== name);
  return on ? [...without, name] : without;
}
