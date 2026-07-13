/**
 * Desktop platform glue — OWNER: W7 packaging (with W3a for the adapter).
 *
 * The web build must never import @tauri-apps/* statically; everything Tauri
 * goes through a VARIABLE-specifier dynamic import behind isTauri() (same seam
 * discipline as core/vault/tauri-adapter.ts), so neither Vite nor tsc resolves
 * the packages at build time and the pure-web bundle stays tauri-free. W7's
 * post-build shim step (scripts/tauri-shims.mjs) makes these specifiers resolve
 * inside WebView2 via an injected import map.
 *
 * Responsibilities landed by W7:
 *  - native folder picker (plugin-dialog) → a live TauriVaultAdapter
 *  - remember the last opened vault so "Reopen last vault" works
 *  - isTauri() detection re-export
 */
import type { VaultAdapter } from '@/core/types';
import { TauriVaultAdapter, isTauri } from '@/core/vault/tauri-adapter';

export { isTauri };

const LAST_VAULT_KEY = 'fable-tauri-vault';

/** Final path segment (handles both '/' and '\\'); a friendly vault name. */
function baseName(p: string): string {
  const norm = p.replace(/[/\\]+$/, '');
  const idx = Math.max(norm.lastIndexOf('/'), norm.lastIndexOf('\\'));
  const name = idx >= 0 ? norm.slice(idx + 1) : norm;
  return name || 'Vault';
}

function rememberVault(path: string): void {
  try {
    localStorage.setItem(LAST_VAULT_KEY, path);
  } catch {
    /* best-effort */
  }
}

function lastVault(): string | null {
  try {
    return localStorage.getItem(LAST_VAULT_KEY);
  } catch {
    return null;
  }
}

/** True when a previously-opened desktop vault path is remembered. */
export function hasLastTauriVault(): boolean {
  return lastVault() !== null;
}

/** Lazily open the native directory dialog; returns the chosen absolute path. */
async function pickVaultFolder(): Promise<string | null> {
  const spec = '@tauri-apps/plugin-dialog';
  const mod = (await import(/* @vite-ignore */ spec)) as {
    open: (opts: Record<string, unknown>) => Promise<string | string[] | null>;
  };
  const picked = await mod.open({
    directory: true,
    multiple: false,
    title: 'Open vault folder',
  });
  return typeof picked === 'string' ? picked : null;
}

/**
 * User gesture: pick a folder with the OS dialog and return a live adapter over
 * it. Returns null when the user cancels. Remembers the path for a later reopen.
 */
export async function openVaultFolderTauri(): Promise<VaultAdapter | null> {
  const path = await pickVaultFolder();
  if (!path) return null;
  rememberVault(path);
  return new TauriVaultAdapter(path, baseName(path));
}

/**
 * Reopen the last desktop vault (no dialog). Null when none was remembered or
 * the folder no longer exists (moved/renamed/unplugged drive) — callers then
 * fall back to the demo vault instead of failing the boot.
 */
export async function reopenLastVaultTauri(): Promise<VaultAdapter | null> {
  const path = lastVault();
  if (!path) return null;
  const adapter = new TauriVaultAdapter(path, baseName(path));
  try {
    if (!(await adapter.exists(''))) return null;
  } catch {
    return null;
  }
  return adapter;
}
