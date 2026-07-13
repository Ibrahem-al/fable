/**
 * App composition root — core (scaffold: DONE, integrator-owned wiring).
 *
 * Boot contract (src/app-init.ts):
 *   1. createApp(adapter)          — core services ready
 *   2. app.settings.load()         — read .obsidian/*.json
 *   3. W3c assigns app.workspace; W3b assigns app.renderer + getActiveEditor
 *   4. module register*(app) calls — views/commands self-register
 *   5. vault.load() + metadataCache.initialize()
 *   6. workspace.restoreLayout()   — then React renders
 * workspace/renderer are typed non-null; they are guaranteed assigned before
 * first render. Touching them earlier is a boot-order bug.
 */
import type { App, MarkdownRenderer, VaultAdapter, WorkspaceAPI } from './types';
import { CommandRegistryImpl, ViewRegistryImpl } from './registry';
import { MetadataCacheImpl } from './metadata/cache';
import { VaultConfigStore } from './settings/config-store';
import { SettingsStoreImpl } from './settings/settings-store';
import { VaultImpl } from './vault/vault';

export function createApp(adapter: VaultAdapter): App {
  const config = new VaultConfigStore(adapter);
  const settings = new SettingsStoreImpl(config);
  const vault = new VaultImpl(adapter, {
    getTrashOption: () => settings.app.trashOption,
  });
  const metadataCache = new MetadataCacheImpl(vault, {
    getNewLinkFormat: () => settings.app.newLinkFormat,
    // W3a request: excluded-files filter enables unlinked-mention exclusion.
    getExcludedFilters: () => settings.app.userIgnoreFilters,
  });
  // W3a request: wire link auto-update now that both vault + cache exist, so an
  // app-initiated rename/move rewrites inbound wikilinks/markdown-links/embeds
  // vault-wide (honoring settings.app.alwaysUpdateLinks). External (watcher)
  // renames bypass Vault.rename and therefore never rewrite links (spec §1.2).
  vault.setLinkUpdate({
    isEnabled: () => settings.app.alwaysUpdateLinks,
    getBacklinks: (f) => metadataCache.getBacklinksForFile(f),
    fileToLinktext: (f, s, o) => metadataCache.fileToLinktext(f, s, o),
  });

  // Teardown callbacks run once on dispose() (vault switch). Modules and the
  // integrator register here to stop global side effects (see App.onUnload).
  const cleanups: Array<() => void> = [];

  const app: App = {
    vault,
    metadataCache,
    config,
    settings,
    commands: new CommandRegistryImpl(),
    views: new ViewRegistryImpl(),
    workspace: null as unknown as WorkspaceAPI, // assigned in app-init (W3c)
    renderer: null as unknown as MarkdownRenderer, // assigned in app-init (W3b)
    getActiveEditor: () => null, // reassigned in app-init (W3b)
    onUnload: (cb) => {
      cleanups.push(cb);
    },
    dispose: () => {
      // LIFO so later-registered teardown (features) runs before core.
      while (cleanups.length > 0) {
        const cb = cleanups.pop();
        try {
          cb?.();
        } catch (err) {
          console.error('[fable] cleanup failed', err);
        }
      }
    },
  };

  // Core teardown: stop the vault adapter watcher (the FSA poll timer) so a
  // replaced adapter doesn't keep polling after a vault switch.
  app.onUnload(() => vault.dispose());

  return app;
}

let current: App | null = null;

export function setApp(app: App): void {
  current = app;
}

/** Imperative access outside React (commands, services). */
export function getApp(): App {
  if (!current) throw new Error('[fable] getApp() before boot completed');
  return current;
}
