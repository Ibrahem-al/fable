/**
 * Config store — OWNER: W3a vault-core (scaffold: DONE / working).
 * Reads/writes <vault>/.obsidian/<name>.json through the adapter.
 * Write style: 2-space pretty JSON; mergeSave preserves unknown keys.
 */
import type { ConfigStore, VaultAdapter } from '../types';
import { parseJsonSafe, stringifyConfig } from '../json';
import { joinPath } from '../paths';

export class VaultConfigStore implements ConfigStore {
  constructor(
    private adapter: VaultAdapter,
    private configDir: string = '.obsidian',
  ) {}

  private pathFor(name: string): string {
    return joinPath(this.configDir, `${name}.json`);
  }

  async load<T>(name: string): Promise<T | null> {
    try {
      const text = await this.adapter.read(this.pathFor(name));
      return parseJsonSafe<T>(text);
    } catch {
      return null; // missing file = no config (defaults apply)
    }
  }

  async save(name: string, data: unknown): Promise<void> {
    await this.adapter.write(this.pathFor(name), stringifyConfig(data));
  }

  async mergeSave(name: string, patch: Record<string, unknown>): Promise<void> {
    const existing = (await this.load<Record<string, unknown>>(name)) ?? {};
    await this.save(name, { ...existing, ...patch });
  }
}
