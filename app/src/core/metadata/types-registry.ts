/**
 * Property-type registry — OWNER: W3a vault-core.
 *
 * Reads/writes `.obsidian/types.json` (digest-core §4.5) and infers a property's
 * type from its value when it has no manual assignment (§4.2). The seven
 * user-facing types map to eight internal tokens (Tags + Aliases are reserved).
 * Read-tolerant (unknown tokens ignored), write-conservative (single top-level
 * `types` object; only assigned names listed).
 *
 * P1 surface: the metadata cache exposes property values; the Properties UI and
 * Bases (W5-later) consume typed values. Wiring into boot is optional — this is
 * a standalone utility until a consumer lands.
 */
import type { VaultPath } from '../types';

export type PropertyType =
  | 'text'
  | 'multitext'
  | 'number'
  | 'checkbox'
  | 'date'
  | 'datetime'
  | 'tags'
  | 'aliases';

export const PROPERTY_TOKENS: readonly PropertyType[] = [
  'text',
  'multitext',
  'number',
  'checkbox',
  'date',
  'datetime',
  'tags',
  'aliases',
];

const TOKEN_SET = new Set<string>(PROPERTY_TOKENS);

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DATETIME_RE = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2})?/;

/** Reserved property names whose type is fixed regardless of value (§4.6). */
function reservedType(name: string): PropertyType | null {
  switch (name.toLowerCase()) {
    case 'tags':
    case 'tag':
      return 'tags';
    case 'aliases':
    case 'alias':
      return 'aliases';
    case 'cssclasses':
    case 'cssclass':
      return 'multitext';
    default:
      return null;
  }
}

/** Infer a property's type from its name + parsed YAML value (§4.2). */
export function inferPropertyType(name: string, value: unknown): PropertyType {
  const reserved = reservedType(name);
  if (reserved) return reserved;
  if (typeof value === 'boolean') return 'checkbox';
  if (typeof value === 'number') return 'number';
  if (Array.isArray(value)) return 'multitext';
  if (value instanceof Date) return 'datetime';
  if (typeof value === 'string') {
    if (DATETIME_RE.test(value)) return 'datetime';
    if (DATE_RE.test(value)) return 'date';
    return 'text';
  }
  return 'text';
}

interface TypeEntry {
  /** Name with original casing (for faithful serialization). */
  name: string;
  type: PropertyType;
}

/** The on-disk shape of `.obsidian/types.json`. */
export interface TypesJson {
  types: Record<string, string>;
}

export class PropertyTypesRegistry {
  private entries = new Map<string, TypeEntry>(); // key: lower-cased name

  /** Populate from a parsed types.json object (tolerant of junk). */
  load(raw: unknown): void {
    this.entries.clear();
    if (!raw || typeof raw !== 'object') return;
    const types = (raw as { types?: unknown }).types;
    if (!types || typeof types !== 'object') return;
    for (const [name, token] of Object.entries(types as Record<string, unknown>)) {
      if (typeof token === 'string' && TOKEN_SET.has(token)) {
        this.entries.set(name.toLowerCase(), { name, type: token as PropertyType });
      }
    }
  }

  /** The manually-assigned type for a name, or null when unassigned. */
  getAssignedType(name: string): PropertyType | null {
    return this.entries.get(name.toLowerCase())?.type ?? null;
  }

  /** Assigned type when present, otherwise inferred from the value. */
  getType(name: string, value?: unknown): PropertyType {
    return this.getAssignedType(name) ?? inferPropertyType(name, value);
  }

  setType(name: string, type: PropertyType): void {
    this.entries.set(name.toLowerCase(), { name, type });
  }

  removeType(name: string): void {
    this.entries.delete(name.toLowerCase());
  }

  /** All assigned names -> type (original casing). */
  all(): Record<string, PropertyType> {
    const out: Record<string, PropertyType> = {};
    for (const { name, type } of this.entries.values()) out[name] = type;
    return out;
  }

  /** Serialize to the types.json shape (empty `types` object when none). */
  serialize(): TypesJson {
    return { types: this.all() };
  }
}

/** Convenience: the config name used by ConfigStore (`types` -> types.json). */
export const TYPES_CONFIG_NAME: VaultPath = 'types';
