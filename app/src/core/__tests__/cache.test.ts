/**
 * Metadata cache — W3a. Resolution semantics, tag union, and INCREMENTAL patch
 * behaviour (never a wholesale recompute) plus unlinked mentions. This is the
 * reactive heart the whole app derives from.
 */
import { describe, expect, it } from 'vitest';
import { MemoryVaultAdapter } from '../vault/memory-adapter';
import { VaultImpl } from '../vault/vault';
import { MetadataCacheImpl, type MetadataCacheOptions } from '../metadata/cache';
import { makeMentionLink, wrapMention } from '@/features/panes/derive';

const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

async function setup(
  files: Record<string, string>,
  opts: MetadataCacheOptions = {},
): Promise<{ vault: VaultImpl; cache: MetadataCacheImpl }> {
  const vault = new VaultImpl(new MemoryVaultAdapter('t', files));
  await vault.load();
  const cache = new MetadataCacheImpl(vault, opts);
  await cache.initialize();
  return { vault, cache };
}

describe('link resolution + backlinks', () => {
  it('resolves wikilinks, markdown links and frontmatter links; tracks ghosts', async () => {
    const { cache } = await setup({
      'A.md': '---\nrelated: "[[B]]"\n---\n[[B]] and [md](C.md) and [[Ghost]]\n',
      'B.md': '# B\n',
      'C.md': '# C\n',
    });
    expect(cache.resolvedLinks['A.md']?.['B.md']).toBe(2); // wikilink + frontmatter link
    expect(cache.resolvedLinks['A.md']?.['C.md']).toBe(1);
    expect(cache.unresolvedLinks['A.md']?.['Ghost']).toBe(1);

    const backlinksB = cache.getBacklinksForFile({ path: 'B.md' } as never);
    expect(backlinksB.has('A.md')).toBe(true);
  });

  it('resolves by alias and computes fileToLinktext per newLinkFormat', async () => {
    let format: 'shortest' | 'relative' | 'absolute' = 'shortest';
    const { vault, cache } = await setup(
      {
        'Notes/Welcome.md': '---\naliases:\n  - Home\n---\n# Welcome\n',
        'Notes/Sub/Ref.md': '[[Home]]\n',
      },
      { getNewLinkFormat: () => format },
    );
    expect(cache.resolvedLinks['Notes/Sub/Ref.md']?.['Notes/Welcome.md']).toBe(1);

    const welcome = vault.getFileByPath('Notes/Welcome.md')!;
    expect(cache.fileToLinktext(welcome, 'Notes/Sub/Ref.md')).toBe('Welcome'); // shortest, unique
    format = 'absolute';
    expect(cache.fileToLinktext(welcome, 'Notes/Sub/Ref.md')).toBe('Notes/Welcome');
    format = 'relative';
    expect(cache.fileToLinktext(welcome, 'Notes/Sub/Ref.md')).toBe('../Welcome');
  });

  it('disambiguates same-basename links deterministically (smallest path)', async () => {
    const { cache } = await setup({
      'Zeta/Dup.md': 'z\n',
      'Alpha/Dup.md': 'a\n',
      'Ref.md': '[[Dup]]\n',
    });
    expect(cache.resolvedLinks['Ref.md']?.['Alpha/Dup.md']).toBe(1); // Alpha < Zeta
  });
});

describe('tags (union, case-fold, hierarchy, first-seen display)', () => {
  it('unions inline + frontmatter tags in one namespace, folds case, keeps first casing', async () => {
    const { cache } = await setup({
      'A.md': '---\ntags: [Inbox/Read]\n---\n#inbox/read again #Meeting\n',
      'B.md': '#meeting note\n',
    });
    const all = cache.getAllTags();
    const meeting = all.find((t) => t.tag.toLowerCase() === '#meeting');
    expect(meeting?.tag).toBe('#Meeting'); // first-seen casing (A before B)
    expect(meeting?.count).toBe(2);

    // hierarchy-inclusive
    expect(cache.getFilesWithTag('#inbox')).toContain('A.md');
    expect(cache.getFilesWithTag('inbox/read')).toContain('A.md');
  });
});

describe('incremental patching', () => {
  it('resolves a ghost link when its target is created (targeted re-resolution)', async () => {
    const { vault, cache } = await setup({ 'A.md': '[[Ghost]]\n' });
    expect(cache.unresolvedLinks['A.md']?.['Ghost']).toBe(1);
    await vault.create('Ghost.md', '# Ghost\n');
    await tick();
    expect(cache.resolvedLinks['A.md']?.['Ghost.md']).toBe(1);
    expect(cache.unresolvedLinks['A.md']?.['Ghost']).toBeUndefined();
  });

  it('re-breaks a link when a modify removes the alias it resolved through', async () => {
    const { vault, cache } = await setup({
      'A.md': '---\naliases:\n  - Foo\n---\n# A\n',
      'B.md': '[[Foo]]\n',
    });
    expect(cache.resolvedLinks['B.md']?.['A.md']).toBe(1);

    await vault.modify(vault.getFileByPath('A.md')!, '# A now aliasless\n');
    await tick();
    expect(cache.resolvedLinks['B.md']?.['A.md']).toBeUndefined();
    expect(cache.unresolvedLinks['B.md']?.['Foo']).toBe(1);
  });

  it('makes inbound links unresolved when a target is deleted', async () => {
    const { vault, cache } = await setup({ 'A.md': '[[B]]\n', 'B.md': '# B\n' });
    expect(cache.resolvedLinks['A.md']?.['B.md']).toBe(1);
    await vault.delete(vault.getFileByPath('B.md')!);
    await tick();
    expect(cache.getCache('B.md')).toBeNull();
    expect(cache.unresolvedLinks['A.md']?.['B']).toBe(1);
  });

  it('re-indexes under the new path on rename', async () => {
    const { vault, cache } = await setup({ 'A.md': '[[B]]\n', 'B.md': '# B\n' });
    await vault.rename(vault.getFileByPath('B.md')!, 'C.md');
    await tick();
    expect(cache.getCache('C.md')).not.toBeNull();
    expect(cache.getCache('B.md')).toBeNull();
  });
});

describe('getUnlinkedMentions', () => {
  it('finds raw-text mentions, skips already-linked ones, self, and excluded files', async () => {
    const filters: string[] = [];
    const { vault, cache } = await setup(
      {
        'Alpha.md': '---\naliases:\n  - Alfa\n---\nAlpha mentions itself.\n',
        'Beta.md': 'See Alpha here, and also [[Alpha]] linked, plus alias Alfa.\n',
        'Gamma.md': 'Alpha appears here too.\n',
      },
      { getExcludedFilters: () => filters },
    );
    const alpha = vault.getFileByPath('Alpha.md')!;

    let mentions = await cache.getUnlinkedMentions(alpha);
    expect(mentions.has('Alpha.md')).toBe(false); // self excluded
    expect(mentions.has('Gamma.md')).toBe(true);

    const betaPositions = mentions.get('Beta.md') ?? [];
    // "Alpha" raw + "Alfa" alias raw = 2; the [[Alpha]] link is skipped
    expect(betaPositions.length).toBe(2);
    const beta = await vault.cachedRead(vault.getFileByPath('Beta.md')!);
    for (const pos of betaPositions) {
      const text = beta.slice(pos.start.offset, pos.end.offset).toLowerCase();
      expect(['alpha', 'alfa']).toContain(text);
    }

    filters.push('Gamma');
    mentions = await cache.getUnlinkedMentions(alpha);
    expect(mentions.has('Gamma.md')).toBe(false); // now excluded
  });

  // W9 P1-1 acceptance repro: a note holding "Deep Work" as raw text surfaces as
  // an unlinked mention of Deep Work.md, and the pane's Link action rewrites that
  // exact occurrence to [[Deep Work]] (canonical form, since the raw text equals
  // the basename). Locks the end-to-end unlinked→link workflow.
  it('surfaces a raw "Deep Work" mention and its Link action writes [[Deep Work]]', async () => {
    const { vault, cache } = await setup(
      {
        'Deep Work.md': '# Deep Work\n',
        'Ideas.md': 'Some thoughts about Zettelkasten today.\nAlso planning more Deep Work this week.\n',
      },
      { getExcludedFilters: () => [] },
    );
    const target = vault.getFileByPath('Deep Work.md')!;
    const mentions = await cache.getUnlinkedMentions(target);
    const positions = mentions.get('Ideas.md') ?? [];
    expect(positions.length).toBe(1);

    const src = vault.getFileByPath('Ideas.md')!;
    const text = await vault.cachedRead(src);
    const pos = positions[0]!;
    const rawMatch = text.slice(pos.start.offset, pos.end.offset);
    expect(rawMatch).toBe('Deep Work');

    // Reproduce the pane's Link action (backlinks-view linkMention).
    const linktext = cache.fileToLinktext(target, src.path); // "Deep Work" (unique basename)
    const replacement = makeMentionLink(linktext, rawMatch); // canonical, text === basename
    expect(replacement).toBe('[[Deep Work]]');
    const rewritten = wrapMention(text, pos.start.offset, pos.end.offset, rawMatch, replacement);
    expect(rewritten).toContain('planning more [[Deep Work]] this week.');
    // Only that one occurrence changed; the rest of the note is byte-identical.
    expect(rewritten).toBe(text.replace('Deep Work', '[[Deep Work]]'));
  });
});

describe('initialize progress', () => {
  it('reports progress ending at total', async () => {
    const vault = new VaultImpl(
      new MemoryVaultAdapter('t', { 'A.md': 'a\n', 'B.md': 'b\n', 'C.md': 'c\n' }),
    );
    await vault.load();
    const cache = new MetadataCacheImpl(vault);
    const calls: Array<[number, number]> = [];
    cache.onProgress = (i, total) => calls.push([i, total]);
    await cache.initialize();
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.at(-1)).toEqual([3, 3]);
  });
});
