/**
 * Demo vault loader — INTEGRATOR-OWNED (scaffold: DONE).
 * Bundles app/demo-vault/* as raw text (Vite glob import) and seeds the
 * in-memory adapter. This same mechanism will power the marketing site's
 * live demo (W8). demo-vault/ is NOT a source module — only this file may
 * import from it.
 */
import { MemoryVaultAdapter } from '@/core/vault/memory-adapter';

const files = import.meta.glob<string>(
  ['../../demo-vault/**/*.{md,canvas,svg}', '../../demo-vault/.obsidian/*.json'],
  { query: '?raw', import: 'default', eager: true },
);

/** Some glob setups skip dot-folders; keep the demo config working regardless. */
const FALLBACK_APP_JSON = `{
  "readableLineLength": true,
  "livePreview": true,
  "newLinkFormat": "shortest",
  "alwaysUpdateLinks": true,
  "attachmentFolderPath": "Attachments"
}
`;

export function createDemoVaultAdapter(): MemoryVaultAdapter {
  const seed: Record<string, string> = {};
  for (const [key, content] of Object.entries(files)) {
    const path = key.replace(/^(\.\.\/)+demo-vault\//, '');
    seed[path] = content;
  }
  if (!seed['.obsidian/app.json']) {
    seed['.obsidian/app.json'] = FALLBACK_APP_JSON;
  }
  return new MemoryVaultAdapter('Fable Demo', seed);
}
