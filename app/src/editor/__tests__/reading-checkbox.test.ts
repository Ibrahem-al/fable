/**
 * Reading-view checkbox source-mapping (QC-3 / QF-3) — node env, no DOM.
 *
 * A rendered task checkbox carries a `data-line` that MUST be the task's exact
 * full-file source line, so clicking it toggles the clicked task and nothing
 * else. The bug had two triggers, both fixed here and locked below:
 *   - frontmatter: the renderer strips YAML before markdown-it, so maps were
 *     body-relative (off by the frontmatter line count);
 *   - nesting: a task inside a `> [!callout]` was re-tokenized in a child state
 *     whose line maps reset toward 0.
 * We render through the SAME markdown-it + OFM pipeline the reading view uses and
 * assert the emitted data-line values, plus the write-back via toggleTaskInText.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import MarkdownIt from 'markdown-it';
import { MemoryVaultAdapter } from '@/core/vault/memory-adapter';
import { VaultImpl } from '@/core/vault/vault';
import { MetadataCacheImpl } from '@/core/metadata/cache';
import type { App } from '@/core/types';
import { installOfmPlugins } from '../reading/md-plugins';
import { stripFrontmatter, frontmatterLineCount, toggleTaskInText } from '../reading/renderer';

let md: MarkdownIt;

async function makeApp(): Promise<App> {
  const adapter = new MemoryVaultAdapter('t', { 'Welcome.md': '# Welcome\n' });
  const vault = new VaultImpl(adapter);
  await vault.load();
  const cache = new MetadataCacheImpl(vault);
  await cache.initialize();
  return { vault, metadataCache: cache, settings: { app: { strictLineBreaks: false } } } as unknown as App;
}

beforeAll(async () => {
  const app = await makeApp();
  md = new MarkdownIt({ html: false, linkify: true, breaks: false });
  installOfmPlugins(md, app);
});

/** Render exactly as the reading renderer does (frontmatter stripped + offset). */
function dataLines(markdown: string): number[] {
  const html = md.render(stripFrontmatter(markdown), {
    sourcePath: 'note.md',
    lineOffset: frontmatterLineCount(markdown),
  });
  return [...html.matchAll(/data-line="(-?\d+)"/g)].map((m) => Number(m[1]));
}

describe('reading checkbox data-line = exact source line', () => {
  it('frontmatter: offsets the task past the stripped YAML block (QC-3)', () => {
    const text = ['---', 'title: T', 'tags:', '  - x', '---', '# H', '', '- [ ] task', ''].join('\n');
    expect(dataLines(text)).toEqual([7]); // full-file line of "- [ ] task"
    expect(text.split('\n')[7]).toBe('- [ ] task');
  });

  it('callout: a task inside > [!note] maps to its real line, not 0 (QF-3)', () => {
    const text = ['- [ ] OUTSIDE', '', '> [!note] Box', '> - [ ] INSIDE'].join('\n');
    // OUTSIDE is line 0; INSIDE (inside the callout) is line 3 — NOT 0.
    expect(dataLines(text)).toEqual([0, 3]);
  });

  it('plain blockquote: a quoted task maps to its own line', () => {
    const text = ['- [ ] top', '', '> - [ ] quoted'].join('\n');
    expect(dataLines(text)).toEqual([0, 2]);
  });

  it('nested lists: each task keeps its own line', () => {
    const text = ['- [ ] a', '  - [ ] b', '    - [ ] c'].join('\n');
    expect(dataLines(text)).toEqual([0, 1, 2]);
  });

  it('frontmatter + callout together compose the offset', () => {
    const text = ['---', 'k: v', '---', '> [!info] T', '> - [ ] deep'].join('\n');
    // frontmatter is 3 lines (0..2); the callout task is on full-file line 4.
    expect(dataLines(text)).toEqual([4]);
    expect(text.split('\n')[4]).toBe('> - [ ] deep');
  });
});

describe('toggleTaskInText writes back to the mapped line only', () => {
  it('checks the exact task, leaving siblings untouched', () => {
    const text = ['- [ ] one', '- [ ] two', '- [ ] three'].join('\n');
    const after = toggleTaskInText(text, 1, true);
    expect(after.split('\n')).toEqual(['- [ ] one', '- [x] two', '- [ ] three']);
  });

  it('toggles a task inside a callout/blockquote (keeps the > prefix)', () => {
    const text = ['> [!note] Box', '> - [ ] inside'].join('\n');
    const after = toggleTaskInText(text, 1, true);
    expect(after.split('\n')[1]).toBe('> - [x] inside');
  });

  it('unchecks a done task and preserves indentation', () => {
    const text = '  - [x] indented done';
    expect(toggleTaskInText(text, 0, false)).toBe('  - [ ] indented done');
  });

  it('is a safe no-op on a non-task line (never corrupts an unrelated line)', () => {
    const text = ['title: T', '- [ ] task'].join('\n');
    expect(toggleTaskInText(text, 0, true)).toBe(text); // line 0 is not a task
    expect(toggleTaskInText(text, 99, true)).toBe(text); // out of range
  });
});
