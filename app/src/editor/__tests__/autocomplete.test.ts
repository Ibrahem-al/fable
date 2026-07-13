/**
 * Autocomplete source tests. The completion source is a pure function of
 * (EditorState, pos); we drive it with a real Vault + MetadataCache and a
 * lightweight CompletionContext, so [[ / # / / triggers are testable in node.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { EditorState } from '@codemirror/state';
import type { CompletionContext, CompletionResult } from '@codemirror/autocomplete';
import { MemoryVaultAdapter } from '@/core/vault/memory-adapter';
import { VaultImpl } from '@/core/vault/vault';
import { MetadataCacheImpl } from '@/core/metadata/cache';
import type { App } from '@/core/types';
import { ofmCompletionSource } from '../autocomplete';

const FILES: Record<string, string> = {
  'Welcome.md': '---\naliases:\n  - Home\n  - Start Here\ntags:\n  - fable/meta\n---\n# Welcome\n\n#fable/guide inline tag\n',
  'Getting Started.md': '# Getting Started\n\n## Your first link\n\ntext ^gs-block\n',
  'Guide/Live Preview.md': '# Live Preview\n',
};

let source: (ctx: CompletionContext) => CompletionResult | null;

function complete(before: string): CompletionResult | null {
  const state = EditorState.create({ doc: before });
  const ctx = { state, pos: before.length, explicit: false } as unknown as CompletionContext;
  return source(ctx);
}

function labels(result: CompletionResult | null): string[] {
  return (result?.options ?? []).map((o) => o.label);
}

function applyOf(result: CompletionResult | null, label: string): string | undefined {
  const opt = result?.options.find((o) => o.label === label);
  return typeof opt?.apply === 'string' ? opt.apply : undefined;
}

beforeAll(async () => {
  const adapter = new MemoryVaultAdapter('t', FILES);
  const vault = new VaultImpl(adapter);
  await vault.load();
  const cache = new MetadataCacheImpl(vault);
  await cache.initialize();
  const app = {
    vault,
    metadataCache: cache,
    settings: { app: { useMarkdownLinks: false } },
    workspace: { getActiveFile: () => 'Getting Started.md' },
    commands: { all: () => [{ id: 'markdown:toggle-preview', name: 'Toggle reading view' }] },
  } as unknown as App;
  source = ofmCompletionSource(app);
});

describe('[[ wikilink completions', () => {
  it('suggests files by basename', () => {
    const r = complete('See [[Get');
    expect(labels(r)).toContain('Getting Started');
    expect(applyOf(r, 'Getting Started')).toBe('Getting Started]]');
  });
  it('suggests aliases and emits [[Note|alias]]', () => {
    const r = complete('[[Hom');
    expect(labels(r)).toContain('Home');
    expect(applyOf(r, 'Home')).toBe('Welcome|Home]]');
  });
  it('suggests headings in a target note ([[Note#…)', () => {
    const r = complete('[[Getting Started#first');
    expect(labels(r)).toContain('Your first link');
    expect(applyOf(r, 'Your first link')).toBe('Your first link]]');
  });
  it('suggests current-note headings ([[#…) using the active file', () => {
    const r = complete('[[#first');
    expect(labels(r)).toContain('Your first link');
  });
  it('suggests blocks ([[Note#^…)', () => {
    const r = complete('[[Getting Started#^gs');
    expect(labels(r)).toContain('^gs-block');
  });
});

describe('# tag completions', () => {
  it('suggests known tags (inline + frontmatter namespace)', () => {
    const r = complete('type #fab');
    const l = labels(r);
    expect(l.some((x) => x.startsWith('#fable'))).toBe(true);
    expect(applyOf(r, '#fable/guide')).toBe('fable/guide');
  });
  it('does not trigger inside a word (email-style)', () => {
    expect(complete('a#fab')).toBeNull();
  });
});

describe('/ slash commands', () => {
  it('suggests editor commands and runs on pick', () => {
    const r = complete('/tog');
    expect(labels(r)).toContain('Toggle reading view');
    const opt = r?.options.find((o) => o.label === 'Toggle reading view');
    expect(typeof opt?.apply).toBe('function');
  });
});
