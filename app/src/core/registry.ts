/**
 * Command & view registries — core singletons (scaffold: DONE, do not rewrite).
 *
 * Modules self-register from their own files (called via src/app-init.ts).
 * This is how the fleet avoids editing shared files: register, don't edit.
 */
import type { Command, CommandRegistry, ViewDefinition, ViewRegistry } from './types';

export class CommandRegistryImpl implements CommandRegistry {
  private commands = new Map<string, Command>();

  register(command: Command): void {
    if (this.commands.has(command.id)) {
      console.warn(`[fable] duplicate command id "${command.id}" — overwriting`);
    }
    this.commands.set(command.id, command);
  }

  unregister(id: string): void {
    this.commands.delete(id);
  }

  get(id: string): Command | null {
    return this.commands.get(id) ?? null;
  }

  all(): Command[] {
    return [...this.commands.values()];
  }

  async execute(id: string): Promise<boolean> {
    const cmd = this.commands.get(id);
    if (!cmd) return false;
    if (cmd.checkCallback) {
      const ok = cmd.checkCallback(false);
      return ok !== false;
    }
    if (cmd.callback) {
      await cmd.callback();
      return true;
    }
    return false;
  }
}

export class ViewRegistryImpl implements ViewRegistry {
  private views = new Map<string, ViewDefinition>();

  register(def: ViewDefinition): void {
    if (this.views.has(def.type)) {
      console.warn(`[fable] duplicate view type "${def.type}" — overwriting`);
    }
    this.views.set(def.type, def);
  }

  get(type: string): ViewDefinition | null {
    return this.views.get(type) ?? null;
  }

  all(): ViewDefinition[] {
    return [...this.views.values()];
  }
}
