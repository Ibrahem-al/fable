/**
 * Property-type registry + inference and cache-persistence guards — W3a.
 */
import { describe, expect, it } from 'vitest';
import { inferPropertyType, PropertyTypesRegistry } from '../metadata/types-registry';
import {
  isEntryFresh,
  isPersistenceAvailable,
  openCachePersistence,
  type PersistedEntry,
} from '../metadata/persist-idb';

describe('inferPropertyType', () => {
  it('fixes reserved names regardless of value', () => {
    expect(inferPropertyType('tags', 'anything')).toBe('tags');
    expect(inferPropertyType('tag', 'x')).toBe('tags'); // legacy singular
    expect(inferPropertyType('aliases', ['x'])).toBe('aliases');
    expect(inferPropertyType('alias', 'x')).toBe('aliases');
    expect(inferPropertyType('cssclasses', ['a'])).toBe('multitext');
  });

  it('infers from value shape', () => {
    expect(inferPropertyType('favorite', true)).toBe('checkbox');
    expect(inferPropertyType('year', 1977)).toBe('number');
    expect(inferPropertyType('cast', ['a', 'b'])).toBe('multitext');
    expect(inferPropertyType('created', '2026-07-12')).toBe('date');
    expect(inferPropertyType('reviewed', '2026-07-12T09:30:00')).toBe('datetime');
    expect(inferPropertyType('title', 'A New Hope')).toBe('text');
  });
});

describe('PropertyTypesRegistry', () => {
  it('loads types.json, prefers assigned types, and round-trips', () => {
    const reg = new PropertyTypesRegistry();
    reg.load({ types: { rating: 'number', source: 'text', junk: 'not-a-token' } });
    expect(reg.getAssignedType('rating')).toBe('number');
    expect(reg.getAssignedType('junk')).toBeNull(); // invalid token ignored

    // assigned overrides inference; unassigned falls back to inference
    expect(reg.getType('rating', 'oops-a-string')).toBe('number');
    expect(reg.getType('year', 1977)).toBe('number'); // inferred

    reg.setType('favorite', 'checkbox');
    reg.removeType('source');
    expect(reg.serialize()).toEqual({ types: { rating: 'number', favorite: 'checkbox' } });
  });

  it('is tolerant of a malformed file', () => {
    const reg = new PropertyTypesRegistry();
    reg.load(null);
    reg.load('garbage');
    reg.load({ nope: 1 });
    expect(reg.serialize()).toEqual({ types: {} });
  });
});

describe('cache persistence guards (Node has no IndexedDB)', () => {
  it('reports unavailable and returns null in the node test env', async () => {
    expect(isPersistenceAvailable()).toBe(false);
    expect(await openCachePersistence('any-vault')).toBeNull();
  });

  it('validates entry freshness by (mtime, size)', () => {
    const entry: PersistedEntry = { path: 'A.md', mtime: 10, size: 3, meta: {} };
    expect(isEntryFresh(entry, { ctime: 0, mtime: 10, size: 3 })).toBe(true);
    expect(isEntryFresh(entry, { ctime: 0, mtime: 11, size: 3 })).toBe(false); // touched
    expect(isEntryFresh(entry, { ctime: 0, mtime: 10, size: 9 })).toBe(false); // grew
    expect(isEntryFresh(entry, undefined)).toBe(false); // gone
  });
});
