/**
 * Demo-vault conformance — W3a. Runs the REAL app/demo-vault corpus through the
 * scanner + cache and asserts the fidelity properties every note depends on.
 * Per .build/MODULES.md, the scanner/cache must handle every note correctly.
 */
import { describe, expect, it } from 'vitest';
import { createDemoVaultAdapter } from '@/demo/demo-vault-data';
import { VaultImpl } from '../vault/vault';
import { MetadataCacheImpl } from '../metadata/cache';

async function loadDemo(): Promise<{ vault: VaultImpl; cache: MetadataCacheImpl }> {
  const vault = new VaultImpl(createDemoVaultAdapter());
  await vault.load();
  const cache = new MetadataCacheImpl(vault, { getNewLinkFormat: () => 'shortest' });
  await cache.initialize();
  return { vault, cache };
}

describe('demo vault conformance', () => {
  it('loads exactly the 11 markdown notes plus canvas + svg attachments', async () => {
    const { vault } = await loadDemo();
    expect(vault.getMarkdownFiles().length).toBe(11);
    expect(vault.getFileByPath('Fable Board.canvas')).not.toBeNull();
    expect(vault.getFileByPath('Attachments/fable-logo.svg')).not.toBeNull();
  });

  it('resolves aliases: [[Welcome to Fable]] targets Welcome.md from several notes', async () => {
    const { cache } = await loadDemo();
    // Getting Started links [[Welcome to Fable|the Welcome note]]
    expect(cache.resolvedLinks['Getting Started.md']?.['Welcome.md']).toBeGreaterThanOrEqual(1);
    // Welcome gathers many backlinks (via its aliases)
    const welcome = cache.getBacklinksForFile({ path: 'Welcome.md' } as never);
    expect(welcome.size).toBeGreaterThanOrEqual(3);
  });

  it('tracks ghost links (Roadmap 2027, 2026-07-13, Plugin API)', async () => {
    const { cache } = await loadDemo();
    expect(cache.unresolvedLinks['Welcome.md']?.['Roadmap 2027']).toBe(1);
    expect(cache.unresolvedLinks['Daily Notes/2026-07-12.md']?.['2026-07-13']).toBe(1);
    expect(cache.unresolvedLinks['Guide/Wikilinks and Embeds.md']?.['Plugin API']).toBe(1);
  });

  it('counts #fable/guide across the 8 guide notes (hierarchy-inclusive)', async () => {
    const { cache } = await loadDemo();
    const guideNotes = cache.getFilesWithTag('#fable/guide');
    expect(guideNotes.length).toBe(8); // Getting Started + 7 Guide/*
    expect(guideNotes).toContain('Getting Started.md');
    expect(guideNotes).toContain('Guide/Live Preview.md');
    // parent #fable is hierarchy-inclusive and adds the meta/build/kickoff notes
    expect(cache.getFilesWithTag('#fable').length).toBeGreaterThan(guideNotes.length);
  });

  it('honors the inline-code / numeric tag traps in Tags and Properties', async () => {
    const { cache } = await loadDemo();
    const tags = cache.getAllTags().map((t) => t.tag.toLowerCase());
    expect(tags).toContain('#y2026'); // real tag
    expect(tags).not.toContain('#2026'); // all-numeric AND inside `code`
  });

  it('indexes quoted frontmatter wikilinks as real links', async () => {
    const { cache } = await loadDemo();
    const resolved = cache.resolvedLinks['Guide/Tags and Properties.md'] ?? {};
    expect(resolved['Guide/Wikilinks and Embeds.md']).toBeGreaterThanOrEqual(1);
    expect(resolved['Guide/Search and Queries.md']).toBeGreaterThanOrEqual(1);
  });

  it('resolves table-escaped-pipe links and skips the inline-code copy', async () => {
    const { cache } = await loadDemo();
    const resolved = cache.resolvedLinks['Guide/Wikilinks and Embeds.md'] ?? {};
    expect(resolved['Welcome.md']).toBeGreaterThanOrEqual(1); // [[Welcome to Fable\|Home]]
    expect(resolved['Guide/Search and Queries.md']).toBeGreaterThanOrEqual(1);
    // the svg embed resolves to the attachment
    expect(resolved['Attachments/fable-logo.svg']).toBeGreaterThanOrEqual(1);
  });

  it('captures block ids and heading links', async () => {
    const { cache } = await loadDemo();
    expect(cache.getCache('Meetings/Fable Kickoff.md')?.blocks?.['prime-invariant']).toBeDefined();
    expect(cache.getCache('Guide/Live Preview.md')?.blocks?.['live-preview-rule']).toBeDefined();
    // heading link [[Fable Kickoff#Decisions]] from Search and Queries resolves to the file
    expect(cache.resolvedLinks['Guide/Search and Queries.md']?.['Meetings/Fable Kickoff.md']).toBeGreaterThanOrEqual(1);
  });

  it('resolves a non-md canvas link that includes its extension', async () => {
    const { cache } = await loadDemo();
    // Graph and Canvas: [[Fable Board.canvas]]
    expect(cache.resolvedLinks['Guide/Graph and Canvas.md']?.['Fable Board.canvas']).toBeGreaterThanOrEqual(1);
  });

  it('parses every note without throwing and yields non-empty metadata', async () => {
    const { vault, cache } = await loadDemo();
    for (const f of vault.getMarkdownFiles()) {
      const meta = cache.getFileCache(f);
      expect(meta, `missing cache for ${f.path}`).not.toBeNull();
      // every demo note has a frontmatter block and at least one section
      expect((meta?.sections ?? []).length, `no sections in ${f.path}`).toBeGreaterThan(0);
    }
  });
});
