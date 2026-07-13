/**
 * Config JSON helpers — core utility (scaffold: DONE, do not rewrite).
 * Compat rules (digests): read-tolerant, write-conservative, preserve unknown
 * keys, 2-space pretty output.
 */

export function parseJsonSafe<T>(text: string | null | undefined): T | null {
  if (text == null || text.trim() === '') return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

/** 2-space pretty JSON + trailing newline (matches observed .obsidian files). */
export function stringifyConfig(data: unknown): string {
  return JSON.stringify(data, null, 2) + '\n';
}

/**
 * core-plugins.json ships in TWO shapes (digest-ecosystem §1.1):
 *  - legacy: array of enabled ids            -> every listed id = true
 *  - current: object map { id: boolean }
 * Always read both; prefer the object shape when writing.
 */
export function readCorePluginsShape(data: unknown): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  if (Array.isArray(data)) {
    for (const id of data) {
      if (typeof id === 'string') out[id] = true;
    }
    return out;
  }
  if (data && typeof data === 'object') {
    for (const [id, val] of Object.entries(data as Record<string, unknown>)) {
      if (typeof val === 'boolean') out[id] = val;
    }
  }
  return out;
}
