/**
 * Live Preview decoration-builder regression tests (node env, fake view).
 *
 * buildInlineDecorations only reads `view.state` + `view.visibleRanges`, so it
 * runs without a DOM/EditorView. W6 regression: half-typed constructs whose
 * display range is empty (`[[]]`, `[[|]]`, `[[x|]]`, `[](url)`) must NOT create a
 * zero-width Mark decoration — CodeMirror throws "Mark decorations may not be
 * empty", which used to crash Live Preview the instant `[[` was typed to trigger
 * wikilink autocomplete.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { EditorState } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { syntaxTree } from '@codemirror/language';
import { MemoryVaultAdapter } from '@/core/vault/memory-adapter';
import { VaultImpl } from '@/core/vault/vault';
import { MetadataCacheImpl } from '@/core/metadata/cache';
import type { App } from '@/core/types';
import { buildInlineDecorations } from '../cm/live-preview';
import { ofmMarkdownExtensions } from '../cm/ofm-language';

let app: App;

async function makeApp(): Promise<App> {
  const adapter = new MemoryVaultAdapter('t', { 'Welcome.md': '# Welcome\n' });
  const vault = new VaultImpl(adapter);
  await vault.load();
  const cache = new MetadataCacheImpl(vault);
  await cache.initialize();
  return {
    vault,
    metadataCache: cache,
    settings: { app: { strictLineBreaks: false } },
  } as unknown as App;
}

/** A minimal stand-in for EditorView: the builder only needs state + visibleRanges. */
function fakeView(doc: string): EditorView {
  const state = EditorState.create({
    doc,
    extensions: markdown({ base: markdownLanguage, extensions: ofmMarkdownExtensions() }),
  });
  return { state, visibleRanges: [{ from: 0, to: state.doc.length }] } as unknown as EditorView;
}

beforeAll(async () => {
  app = await makeApp();
});

describe('Live Preview: empty-range decorations never crash', () => {
  const crashy = [
    '[[]]', // half-typed wikilink (typed to open autocomplete) — the reported crash
    '[[|]]', // empty target + empty display
    '[[Welcome|]]', // empty display after pipe
    '[](https://x.com)', // empty markdown-link label
    'text [[]] more', // empty wikilink mid-line
    'a [[Welcome]] b [[]] c', // valid + empty wikilinks together
  ];
  for (const doc of crashy) {
    it(`builds decorations without throwing for ${JSON.stringify(doc)}`, () => {
      expect(() => buildInlineDecorations(fakeView(doc), app, 'note.md')).not.toThrow();
    });
  }

  it('still decorates a well-formed wikilink (guard did not over-skip)', () => {
    const bundle = buildInlineDecorations(fakeView('see [[Welcome]] here'), app, 'note.md');
    // The decoration set is non-empty for a resolvable link.
    expect(bundle.deco.size).toBeGreaterThan(0);
  });
});

describe('display math inside a list item (QF-6)', () => {
  function inlineMathSpans(doc: string): Array<[number, number]> {
    const state = EditorState.create({
      doc,
      extensions: markdown({ base: markdownLanguage, extensions: ofmMarkdownExtensions() }),
    });
    const out: Array<[number, number]> = [];
    syntaxTree(state).iterate({
      enter: (n) => {
        if (n.name === 'InlineMath') out.push([n.from, n.to]);
      },
    });
    return out;
  }

  it('$$…$$ in a list item parses as ONE InlineMath node (no stray $)', () => {
    const doc = '- nested $$\\int_0^1$$';
    const start = doc.indexOf('$$');
    // The whole $$…$$ is one node — not $ + inline $…$ + $.
    expect(inlineMathSpans(doc)).toEqual([[start, doc.length]]);
  });

  it('plain inline $…$ is unaffected', () => {
    const doc = 'a $x+1$ b';
    expect(inlineMathSpans(doc)).toEqual([[2, 7]]);
  });

  it('an unterminated $$ is not treated as math', () => {
    expect(inlineMathSpans('- nested $$oops')).toEqual([]);
  });
});
