/* QA-COMPAT shared loader — points the test harness at the on-disk torture vault. */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, relative, sep } from 'node:path';
import { MemoryVaultAdapter } from '@/core/vault/memory-adapter';
import { VaultImpl } from '@/core/vault/vault';
import { MetadataCacheImpl } from '@/core/metadata/cache';

export const VAULT_ROOT = fileURLToPath(
  new URL('../../../../.build/qa/torture-vault', import.meta.url),
);

const BIN = /\.(png|jpe?g|gif|webp|avif|bmp|pdf|mp3|m4a|ogg|wav|flac|mp4|webm|mov|mkv)$/i;

export function loadSeed(root = VAULT_ROOT): Record<string, string | ArrayBuffer> {
  const seed: Record<string, string | ArrayBuffer> = {};
  const walk = (dir: string): void => {
    for (const name of readdirSync(dir)) {
      const abs = join(dir, name);
      if (statSync(abs).isDirectory()) {
        walk(abs);
        continue;
      }
      const rel = relative(root, abs).split(sep).join('/');
      if (BIN.test(rel)) {
        const buf = readFileSync(abs);
        seed[rel] = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
      } else {
        // utf8 string retains BOM + CRLF, exactly like the demo's ?raw glob path
        seed[rel] = readFileSync(abs, 'utf8');
      }
    }
  };
  walk(root);
  return seed;
}

export async function loadTortureVault(): Promise<{ vault: VaultImpl; cache: MetadataCacheImpl }> {
  const vault = new VaultImpl(new MemoryVaultAdapter('Torture', loadSeed()));
  await vault.load();
  const cache = new MetadataCacheImpl(vault, { getNewLinkFormat: () => 'shortest' });
  await cache.initialize();
  return { vault, cache };
}

export const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0));
