/**
 * W9 P1-2 — frontmatter property editing helpers (pure, node env).
 * Locks the write-conservative YAML edits behind the Live Preview Properties
 * widget: order / unknown-keys / comments survive, only the touched key changes,
 * and the block is dispatched over exactly the frontmatter range.
 */
import { describe, expect, it } from 'vitest';
import {
  readProps,
  setProp,
  deleteProp,
  hasProp,
  inferType,
  frontmatterBlockRange,
} from '../cm/frontmatter-edit';

const BLOCK = [
  '---',
  'title: Tags and Properties',
  'tags:',
  '  - fable/guide',
  '  - metadata',
  'year: 2026',
  'rating: 4.5',
  'favorite: true',
  'created: 2026-07-01',
  '# a standing comment',
  'reviewed: 2026-07-12T09:30:00',
  '---',
].join('\n');

describe('inferType', () => {
  it('maps JS values to editing controls', () => {
    expect(inferType(true)).toBe('checkbox');
    expect(inferType(2026)).toBe('number');
    expect(inferType(['a', 'b'])).toBe('list');
    expect(inferType('2026-07-01')).toBe('date');
    expect(inferType('2026-07-12T09:30:00')).toBe('datetime');
    expect(inferType('hello')).toBe('text');
  });
});

describe('readProps', () => {
  it('reads typed rows in source order', () => {
    const rows = readProps(BLOCK);
    expect(rows.map((r) => r.key)).toEqual([
      'title',
      'tags',
      'year',
      'rating',
      'favorite',
      'created',
      'reviewed',
    ]);
    const by = Object.fromEntries(rows.map((r) => [r.key, r]));
    expect(by['title']!.type).toBe('text');
    expect(by['tags']!.type).toBe('list');
    expect(by['tags']!.value).toEqual(['fable/guide', 'metadata']);
    expect(by['year']!.type).toBe('number');
    expect(by['year']!.value).toBe(2026);
    expect(by['favorite']!.type).toBe('checkbox');
    expect(by['favorite']!.value).toBe(true);
    expect(by['created']!.type).toBe('date');
  });

  it('returns [] for an empty block', () => {
    expect(readProps('---\n---')).toEqual([]);
  });
});

describe('setProp (write-conservative)', () => {
  it('changes ONLY the edited scalar line, preserving comments + order', () => {
    const out = setProp(BLOCK, 'year', 1978);
    expect(out).toBe(BLOCK.replace('year: 2026', 'year: 1978'));
    expect(out).toContain('# a standing comment'); // comment survives
  });

  it('writes a boolean as true/false (checkbox round-trip)', () => {
    const out = setProp(BLOCK, 'favorite', false);
    expect(out).toContain('favorite: false');
    expect(out).not.toContain('favorite: true');
  });

  it('writes a list in block style', () => {
    const out = setProp(BLOCK, 'tags', ['x', 'y', 'z']);
    expect(out).toContain('tags:\n  - x\n  - y\n  - z');
  });

  it('appends a brand-new key before the closing fence', () => {
    const out = setProp(BLOCK, 'status', 'active');
    const lines = out.split('\n');
    expect(lines[lines.length - 1]).toBe('---');
    expect(lines[lines.length - 2]).toBe('status: active');
  });

  it('quotes values that need it and never corrupts the fences', () => {
    const out = setProp('---\ntitle: X\n---', 'title', 'a: b # c');
    expect(out).toBe('---\ntitle: "a: b # c"\n---');
  });

  it('adds the first property to an empty frontmatter block', () => {
    expect(setProp('---\n---', 'title', 'Hi')).toBe('---\ntitle: Hi\n---');
  });
});

describe('deleteProp', () => {
  it('removes only that key, keeping order + comments + unknown keys', () => {
    const out = deleteProp(BLOCK, 'rating');
    expect(hasProp(out, 'rating')).toBe(false);
    expect(out).toContain('# a standing comment');
    expect(readProps(out).map((r) => r.key)).toEqual([
      'title',
      'tags',
      'year',
      'favorite',
      'created',
      'reviewed',
    ]);
  });

  it('collapses to an empty block when the last key is removed', () => {
    expect(deleteProp('---\nonly: 1\n---', 'only')).toBe('---\n---');
  });
});

describe('frontmatterBlockRange', () => {
  it('spans fence-to-fence and excludes the body', () => {
    const doc = BLOCK + '\n\nBody text here.\n';
    const r = frontmatterBlockRange(doc)!;
    expect(r.from).toBe(0);
    expect(doc.slice(r.from, r.to)).toBe(BLOCK);
    // body is untouched by construction
    expect(doc.slice(r.to)).toBe('\n\nBody text here.\n');
  });

  it('returns null without frontmatter', () => {
    expect(frontmatterBlockRange('# Just a note\n')).toBeNull();
    expect(frontmatterBlockRange('---\nno close fence\n')).toBeNull();
  });
});
