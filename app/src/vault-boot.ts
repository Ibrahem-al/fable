/**
 * Vault-source selection + switching — INTEGRATOR-OWNED (W4).
 *
 * The scaffold booted only the in-memory demo vault. This module wires the real
 * vault-open UX on top of W3a's adapters:
 *  - `openVaultFolderInteractive()` — a user gesture calls showDirectoryPicker,
 *    persists the picked handle (W3a's IndexedDB helpers) for a later reopen,
 *    and returns a live `FsaVaultAdapter`.
 *  - `reopenLastVaultInteractive()` — a user gesture re-grants permission on the
 *    persisted handle and reopens it.
 *  - `resolveBootAdapter()` — first-boot adapter: a *seamless* reopen of the last
 *    vault when permission is still granted (no prompt), else the demo vault.
 *  - `openDemoVault` / `getDemoAdapter` — the way back to the demo vault.
 *
 * Switching vaults is an in-app remount (main.tsx re-renders on the new adapter),
 * NOT a page reload: an FSA handle's readwrite permission is only guaranteed for
 * the page lifetime, so a reload would drop it back to "prompt" and cannot be
 * re-granted without another gesture. Keeping the live handle avoids that.
 *
 * Feature-detection: the FSA entry points no-op / return null when
 * showDirectoryPicker is absent (non-Chromium); callers gate their UI on
 * `isFsaSupported()` (or on the command being registered). The Tauri desktop
 * path stays behind its platform seam — config-only until W7 lands the picker.
 */
import type { VaultAdapter } from '@/core/types';
import {
  FsaVaultAdapter,
  ensureReadWritePermission,
  loadPersistedVaultHandle,
  persistVaultHandle,
} from '@/core/vault/fsa-adapter';
import { isTauri } from '@/core/vault/tauri-adapter';
import { openVaultFolderTauri, reopenLastVaultTauri } from '@/platform/desktop';
import { createDemoVaultAdapter } from '@/demo/demo-vault-data';

/** showDirectoryPicker isn't in every lib.dom version — narrow it here. */
interface DirectoryPickerWindow {
  showDirectoryPicker?: (opts?: {
    mode?: 'read' | 'readwrite';
  }) => Promise<FileSystemDirectoryHandle>;
}

interface PermissionCapableHandle {
  queryPermission?: (opts: { mode: 'read' | 'readwrite' }) => Promise<PermissionState>;
}

const INTENT_KEY = 'fable-vault-intent';
type VaultIntent = 'demo' | 'fsa';

function getIntent(): VaultIntent {
  try {
    return localStorage.getItem(INTENT_KEY) === 'fsa' ? 'fsa' : 'demo';
  } catch {
    return 'demo';
  }
}

function setIntent(intent: VaultIntent): void {
  try {
    localStorage.setItem(INTENT_KEY, intent);
  } catch {
    /* private-mode / no storage: best-effort */
  }
}

/** True when the browser can open a real on-disk folder (Chromium FSA). */
export function isFsaSupported(): boolean {
  return FsaVaultAdapter.isSupported();
}

/** The in-memory demo vault (also powers the website demo). */
export function getDemoAdapter(): VaultAdapter {
  return createDemoVaultAdapter();
}

/** Query-only (no prompt) permission check — safe to call outside a gesture. */
async function permissionAlreadyGranted(handle: FileSystemDirectoryHandle): Promise<boolean> {
  const h = handle as unknown as PermissionCapableHandle;
  try {
    return (await h.queryPermission?.({ mode: 'readwrite' })) === 'granted';
  } catch {
    return false;
  }
}

/**
 * The adapter to boot with. When the user last used a real folder AND its
 * readwrite permission is still granted (no prompt needed), reopen it seamlessly;
 * otherwise fall back to the demo vault. Never throws.
 */
export async function resolveBootAdapter(): Promise<VaultAdapter> {
  // Desktop seam (W7): under Tauri, seamlessly reopen the last real vault
  // (there is no permission gate on desktop — the remembered path either still
  // exists or we fall back to the demo). Never runs in the pure web build.
  if (isTauri()) {
    if (getIntent() === 'fsa') {
      try {
        const reopened = await reopenLastVaultTauri();
        if (reopened) return reopened;
      } catch (err) {
        console.warn('[fable] desktop vault reopen failed; using demo vault', err);
      }
    }
    return getDemoAdapter();
  }
  if (getIntent() === 'fsa' && isFsaSupported()) {
    try {
      const handle = await loadPersistedVaultHandle();
      if (handle && (await permissionAlreadyGranted(handle))) {
        return new FsaVaultAdapter(handle);
      }
    } catch (err) {
      console.warn('[fable] seamless vault reopen failed; using demo vault', err);
    }
  }
  return getDemoAdapter();
}

/**
 * User gesture: prompt for a folder, persist the handle for later reopen, and
 * return a live adapter. Returns null when unsupported or the user cancels.
 */
export async function openVaultFolderInteractive(): Promise<VaultAdapter | null> {
  // Desktop (W7): use the native OS folder dialog + TauriVaultAdapter.
  if (isTauri()) {
    const next = await openVaultFolderTauri();
    if (next) setIntent('fsa'); // reuse the "real vault" intent marker
    return next;
  }
  const picker = (window as unknown as DirectoryPickerWindow).showDirectoryPicker;
  if (!picker) return null;
  let handle: FileSystemDirectoryHandle;
  try {
    handle = await picker({ mode: 'readwrite' });
  } catch {
    return null; // user dismissed the picker (AbortError) — not an error
  }
  try {
    await persistVaultHandle(handle);
    setIntent('fsa');
  } catch (err) {
    console.warn('[fable] could not persist vault handle', err);
  }
  return new FsaVaultAdapter(handle);
}

/**
 * User gesture: reopen the previously-persisted vault, re-granting readwrite
 * permission (may prompt). Returns null when there is no saved vault or the
 * grant is refused.
 */
export async function reopenLastVaultInteractive(): Promise<VaultAdapter | null> {
  // Desktop (W7): reconstruct the adapter over the remembered vault path.
  if (isTauri()) {
    return reopenLastVaultTauri();
  }
  let handle: FileSystemDirectoryHandle | null = null;
  try {
    handle = await loadPersistedVaultHandle();
  } catch {
    return null;
  }
  if (!handle) return null;
  const ok = await ensureReadWritePermission(handle);
  if (!ok) return null;
  setIntent('fsa');
  return new FsaVaultAdapter(handle);
}

/** True when a previously-persisted vault handle exists (for a Reopen affordance). */
export async function hasPersistedVault(): Promise<boolean> {
  try {
    return (await loadPersistedVaultHandle()) !== null;
  } catch {
    return false;
  }
}

/** Record the intent to boot into the demo vault next launch. */
export function markDemoIntent(): void {
  setIntent('demo');
}

/* ---------------------------------------------------------------------------
 * Switch channel: a command (registered per-app in app-init) asks main.tsx —
 * which owns the React root — to rebuild the app on a new adapter and re-render.
 * ------------------------------------------------------------------------- */

let switchHandler: ((adapter: VaultAdapter) => void) | null = null;

/** main.tsx registers the remount handler once. */
export function setVaultSwitchHandler(fn: (adapter: VaultAdapter) => void): void {
  switchHandler = fn;
}

/** Request a remount onto `adapter` (no-op before main.tsx wires the handler). */
export function requestVaultSwitch(adapter: VaultAdapter): void {
  if (!switchHandler) {
    console.warn('[fable] vault switch requested before boot completed');
    return;
  }
  switchHandler(adapter);
}
