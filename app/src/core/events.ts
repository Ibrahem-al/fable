/**
 * Typed event emitter — core utility (scaffold: DONE, do not rewrite).
 * Framework-free; used by Vault, MetadataCache, Workspace service, Settings.
 */
import type { EventMap, TypedEmitter } from './types';

type AnyHandler = (...args: never[]) => void;

export class Emitter<E extends EventMap> implements TypedEmitter<E> {
  private handlers = new Map<keyof E, Set<AnyHandler>>();

  on<K extends keyof E>(event: K, handler: E[K]): () => void {
    let set = this.handlers.get(event);
    if (!set) {
      set = new Set();
      this.handlers.set(event, set);
    }
    set.add(handler as AnyHandler);
    return () => this.off(event, handler);
  }

  off<K extends keyof E>(event: K, handler: E[K]): void {
    this.handlers.get(event)?.delete(handler as AnyHandler);
  }

  emit<K extends keyof E>(event: K, ...args: Parameters<E[K]>): void {
    const set = this.handlers.get(event);
    if (!set || set.size === 0) return;
    // Copy so handlers can unsubscribe during dispatch.
    for (const handler of [...set]) {
      try {
        (handler as (...a: Parameters<E[K]>) => void)(...args);
      } catch (err) {
        console.error(`[fable] event handler error for "${String(event)}"`, err);
      }
    }
  }

  removeAllListeners(): void {
    this.handlers.clear();
  }
}
