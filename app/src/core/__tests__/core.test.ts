/**
 * Core smoke tests — prove the vitest harness + the working scaffold pieces.
 * Builders add their own module tests next to their code (same pattern).
 */
import { describe, expect, it } from 'vitest';
import { MemoryVaultAdapter } from '../vault/memory-adapter';
import { VaultImpl } from '../vault/vault';
import { MetadataCacheImpl } from '../metadata/cache';
import { scanMarkdown } from '../metadata/ofm-scan';
import { prepareFuzzySearch } from '../fuzzy';
import { readCorePluginsShape } from '../json';
import { parseCanvas, serializeCanvas } from '../../features/canvas/canvas-format';

const NOTE_A = `---
tags: [alpha, inbox/deep]
aliases:
  - First Note
---

# Heading One

Link to [[Note B|the second]] and missing [[Ghost Note]]. #alpha/child #y2026
Not a tag: #1984

- [ ] open task
- [x] done task ^block-1
`;

const NOTE_B = `# Note B\n\nBack to [[Note A]].\n`;

function makeVault() {
  const adapter = new MemoryVaultAdapter('test', {
    'Note A.md': NOTE_A,
    'Sub/Note B.md': NOTE_B,
  });
  return new VaultImpl(adapter);
}

describe('memory adapter + vault', () => {
  it('loads, creates, renames, deletes', async () => {
    const vault = makeVault();
    await vault.load();
    expect(vault.getMarkdownFiles().length).toBe(2);
    expect(vault.getFileByPath('sub/note b.md')?.path).toBe('Sub/Note B.md'); // ci lookup

    const created = await vault.create('New/Thing.md', 'hello');
    expect(created.parent).toBe('New');
    expect(vault.getFolderByPath('New')?.children).toContain('New/Thing.md');

    await vault.rename(created, 'New/Renamed.md');
    expect(vault.getFileByPath('New/Thing.md')).toBeNull();
    expect(await vault.cachedRead(vault.getFileByPath('New/Renamed.md')!)).toBe('hello');

    await vault.delete(vault.getFileByPath('New/Renamed.md')!); // falls back to .trash
    expect(vault.getFileByPath('New/Renamed.md')).toBeNull();
  });
});

describe('ofm-scan', () => {
  it('extracts frontmatter, headings, links, tags, blocks, tasks', () => {
    const meta = scanMarkdown(NOTE_A);
    expect(meta.frontmatter?.['tags']).toEqual(['alpha', 'inbox/deep']);
    expect(meta.headings?.[0]).toMatchObject({ heading: 'Heading One', level: 1 });
    expect(meta.links?.map((l) => l.link)).toEqual(['Note B', 'Ghost Note']);
    expect(meta.links?.[0]?.displayText).toBe('the second');
    const tags = meta.tags?.map((t) => t.tag) ?? [];
    expect(tags).toContain('#alpha/child');
    expect(tags).toContain('#y2026');
    expect(tags).not.toContain('#1984'); // all-numeric is not a tag
    expect(meta.blocks?.['block-1']).toBeDefined();
    expect(meta.listItems?.filter((i) => i.task !== undefined).length).toBe(2);
  });

  it('requires a space for headings ("#tag" is not a heading)', () => {
    const meta = scanMarkdown('#tag at line start\n');
    expect(meta.headings ?? []).toHaveLength(0);
    expect(meta.tags?.[0]?.tag).toBe('#tag');
  });
});

describe('metadata cache', () => {
  it('resolves links, tracks backlinks, unresolved, tags, aliases', async () => {
    const vault = makeVault();
    await vault.load();
    const cache = new MetadataCacheImpl(vault);
    await cache.initialize();

    expect(cache.resolvedLinks['Note A.md']?.['Sub/Note B.md']).toBe(1);
    expect(cache.unresolvedLinks['Note A.md']?.['Ghost Note']).toBe(1);

    const noteB = vault.getFileByPath('Sub/Note B.md')!;
    expect(cache.getBacklinksForFile(noteB).has('Note A.md')).toBe(true);

    // frontmatter + inline tags share one namespace
    const tagNames = cache.getAllTags().map((t) => t.tag.toLowerCase());
    expect(tagNames).toContain('#alpha');
    expect(cache.getFilesWithTag('#inbox')).toContain('Note A.md'); // hierarchy-inclusive

    const noteA = vault.getFileByPath('Note A.md')!;
    expect(cache.getAliases(noteA)).toContain('First Note');
    expect(cache.getFirstLinkpathDest('first note', 'Sub/Note B.md')?.path).toBe('Note A.md');

    // creating the ghost target resolves the link
    await vault.create('Ghost Note.md', 'now real');
    await new Promise((r) => setTimeout(r, 0));
    expect(cache.resolvedLinks['Note A.md']?.['Ghost Note.md']).toBe(1);
    expect(cache.unresolvedLinks['Note A.md']?.['Ghost Note']).toBeUndefined();
  });
});

describe('fuzzy', () => {
  it('ranks word-start and consecutive matches higher', () => {
    const match = prepareFuzzySearch('gs');
    const a = match('Getting Started');
    const b = match('Regressions');
    expect(a).not.toBeNull();
    expect(b).not.toBeNull();
    expect(a!.score).toBeGreaterThan(b!.score);
    expect(match('zzz')).toBeNull();
  });
});

describe('config shapes', () => {
  it('reads both core-plugins.json shapes', () => {
    expect(readCorePluginsShape(['graph', 'backlink'])).toEqual({ graph: true, backlink: true });
    expect(readCorePluginsShape({ graph: true, canvas: false })).toEqual({
      graph: true,
      canvas: false,
    });
  });

  it('round-trips canvas JSON preserving unknown fields', () => {
    const raw = JSON.stringify({
      nodes: [
        { id: 'n1', type: 'text', x: 0, y: 0, width: 100, height: 50, text: 'hi', customExt: 42 },
      ],
      edges: [],
      futureTopLevel: 'kept',
    });
    const parsed = parseCanvas(raw);
    expect(parsed.nodes[0]?.['customExt']).toBe(42);
    expect(parsed['futureTopLevel']).toBe('kept');
    const out = serializeCanvas(parsed);
    expect(out).toContain('"customExt": 42');
    expect(out).toContain('"futureTopLevel": "kept"');
  });
});
