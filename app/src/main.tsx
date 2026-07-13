/**
 * Entry point — INTEGRATOR-OWNED.
 *
 * Owns the single React root and the vault-switch remount: opening a folder (or
 * returning to the demo) rebuilds the App on the new adapter and re-renders into
 * the same root. This is an in-app remount (not a page reload) so a live FSA
 * folder handle keeps its readwrite permission for the page lifetime.
 */
import { StrictMode } from 'react';
import type { Root } from 'react-dom/client';
import { createRoot } from 'react-dom/client';
import type { App, VaultAdapter } from '@/core/types';
import { AppShell } from '@/workspace/components/app-shell';
import { setVaultSwitchHandler } from '@/vault-boot';
import { initApp } from './app-init';
import './styles/tokens.css';
import './styles/base.css';

const rootEl = document.getElementById('root');
if (!rootEl) throw new Error('[fable] #root element missing');
const mountEl: HTMLElement = rootEl;

let root: Root | null = null;
let currentApp: App | null = null;

function render(app: App): void {
  currentApp = app;
  root ??= createRoot(mountEl);
  root.render(
    <StrictMode>
      <AppShell app={app} />
    </StrictMode>,
  );
}

function bootFailed(err: unknown): void {
  console.error('[fable] boot failed', err);
  mountEl.textContent = 'Fable failed to start — see the console.';
}

// A vault command asks to switch: tear down the outgoing app (stop its adapter
// watcher + workspace store subscription — W6 lifecycle fix), then rebuild on
// the new adapter and re-render into the same root.
setVaultSwitchHandler((adapter: VaultAdapter) => {
  currentApp?.dispose();
  initApp(adapter).then(render).catch(bootFailed);
});

initApp().then(render).catch(bootFailed);
