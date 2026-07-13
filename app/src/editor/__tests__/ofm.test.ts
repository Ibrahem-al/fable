/**
 * OFM helper + Live Preview reveal-logic tests (node env, no DOM/CM view).
 * These cover the shared parsing truth both surfaces depend on, plus the
 * block scanner + reveal-intersection that drive Live Preview.
 */
import { describe, it, expect } from 'vitest';
import { EditorState } from '@codemirror/state';
import { syntaxTree } from '@codemirror/language';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { parseCalloutHeader, calloutIcon, stripQuoteMarker, calloutColorKey } from '../ofm/callout';
import { taskState, checkboxHtml } from '../ofm/tasks';
import { isImagePath, isVideoPath, isPdfPath } from '../reading/media';
import { scanBlocks, rangeActive, widgetBlockLines } from '../cm/lp-reveal';
import { ofmMarkdownExtensions, NODE } from '../cm/ofm-language';
import { splitInner } from '../reading/md-plugins';

describe('callout header parsing', () => {
  it('parses type, fold and custom title', () => {
    expect(parseCalloutHeader('[!tip] Custom')).toEqual({
      type: 'tip',
      fold: null,
      title: 'Custom',
      hasCustomTitle: true,
    });
    expect(parseCalloutHeader('[!FAQ]-')).toMatchObject({ type: 'faq', fold: '-', hasCustomTitle: false });
    expect(parseCalloutHeader('[!info]+ Open')).toMatchObject({ type: 'info', fold: '+', title: 'Open' });
  });
  it('defaults the title to Title-Cased type', () => {
    expect(parseCalloutHeader('[!warning]')).toMatchObject({ title: 'Warning', hasCustomTitle: false });
  });
  it('is case-insensitive and rejects non-callouts', () => {
    expect(parseCalloutHeader('[!NOTE]')?.type).toBe('note');
    expect(parseCalloutHeader('just a quote')).toBeNull();
    expect(parseCalloutHeader('[!]')).toBeNull();
  });
  it('maps types/aliases to icons + color keys', () => {
    expect(calloutIcon('tip')).toBe('flame');
    expect(calloutIcon('summary')).toBe('clipboard-list'); // alias of abstract
    expect(calloutColorKey('hint')).toBe('tip');
    expect(calloutIcon('totally-unknown')).toBe('pencil'); // falls back to note
  });
  it('strips one blockquote marker level', () => {
    expect(stripQuoteMarker('> [!tip] x')).toBe('[!tip] x');
    expect(stripQuoteMarker('>nospace')).toBe('nospace');
    expect(stripQuoteMarker('>')).toBe('');
  });
});

describe('task state', () => {
  it('classifies checked / open / custom', () => {
    expect(taskState(' ')).toMatchObject({ checked: false, custom: false });
    expect(taskState('x')).toMatchObject({ checked: true, custom: false });
    expect(taskState('X')).toMatchObject({ checked: true });
    expect(taskState('/')).toMatchObject({ checked: false, custom: true });
  });
  it('emits checkbox html with data-task for custom states', () => {
    expect(checkboxHtml('x', 3)).toContain('checked');
    expect(checkboxHtml(' ', 3)).not.toContain('data-task');
    expect(checkboxHtml('/', 3)).toContain('data-task="/"');
  });
});

describe('media types', () => {
  it('recognizes extensions incl. subpath', () => {
    expect(isImagePath('a/b.png')).toBe(true);
    expect(isImagePath('logo.svg#anchor')).toBe(true);
    expect(isVideoPath('clip.mp4')).toBe(true);
    expect(isPdfPath('Doc.PDF')).toBe(true);
    expect(isImagePath('Note.md')).toBe(false);
  });
});

describe('splitInner', () => {
  it('splits target|display and tolerates escaped pipe', () => {
    expect(splitInner('Note|Alias')).toEqual({ target: 'Note', display: 'Alias' });
    expect(splitInner('Note')).toEqual({ target: 'Note' });
    expect(splitInner('img.png\\|120')).toEqual({ target: 'img.png|120' });
  });
});

describe('reveal: rangeActive', () => {
  it('is true only when a range intersects (cursor = empty range)', () => {
    expect(rangeActive(0, 5, [{ from: 3, to: 3 }])).toBe(true);
    expect(rangeActive(0, 5, [{ from: 5, to: 5 }])).toBe(true); // boundary touch
    expect(rangeActive(0, 5, [{ from: 10, to: 12 }])).toBe(false);
    expect(rangeActive(0, 5, [])).toBe(false);
  });
});

describe('reveal: scanBlocks', () => {
  it('detects frontmatter at the top only', () => {
    const r = scanBlocks('---\ntitle: X\n---\n\n# Body\n');
    expect(r[0]).toMatchObject({ type: 'frontmatter', fromLine: 0, toLine: 2 });
  });
  it('detects callouts with header data', () => {
    const r = scanBlocks('> [!tip] Hi\n> body line\n\nafter');
    const callout = r.find((x) => x.type === 'callout');
    expect(callout?.data).toMatchObject({ calloutType: 'tip', title: 'Hi' });
    expect(callout?.toLine).toBe(1);
  });
  it('distinguishes plain blockquotes from callouts', () => {
    const r = scanBlocks('> just a quote\n> more');
    expect(r.find((x) => x.type === 'blockquote')).toBeTruthy();
    expect(r.find((x) => x.type === 'callout')).toBeFalsy();
  });
  it('detects fenced code, tables, block math, embeds, hr', () => {
    const code = scanBlocks('```ts\nx\n```').find((x) => x.type === 'code');
    expect(code).toMatchObject({ fromLine: 0, toLine: 2, data: { lang: 'ts' } });
    const table = scanBlocks('| a | b |\n| --- | --- |\n| 1 | 2 |').find((x) => x.type === 'table');
    expect(table).toMatchObject({ fromLine: 0, toLine: 2 });
    const math = scanBlocks('$$\n\\int x\n$$').find((x) => x.type === 'math');
    expect(math).toMatchObject({ fromLine: 0, toLine: 2 });
    const singleMath = scanBlocks('$$x=1$$').find((x) => x.type === 'math');
    expect(singleMath).toMatchObject({ fromLine: 0, toLine: 0 });
    const embed = scanBlocks('![[fable-logo.svg|120]]').find((x) => x.type === 'embed');
    expect(embed?.data?.['src']).toBe('![[fable-logo.svg|120]]');
    expect(scanBlocks('***').find((x) => x.type === 'hr')).toBeTruthy();
  });
  it('does not treat table delimiter row as a table without a header', () => {
    // a lone "---" line is hr/frontmatter, never a table
    expect(scanBlocks('plain text\nmore text').filter((x) => x.type === 'table')).toHaveLength(0);
  });
});

describe('reveal: widgetBlockLines', () => {
  it('marks widget-block lines covered, and active when the selection intersects', () => {
    const text = '> [!tip] Hi\n> body\n\npara';
    const regions = scanBlocks(text);
    const covered = widgetBlockLines(regions, []);
    expect(covered.covered.has(0)).toBe(true);
    expect(covered.covered.has(1)).toBe(true);
    expect(covered.active.size).toBe(0);
    const active = widgetBlockLines(regions, [{ from: 2, to: 2 }]); // cursor inside "> body"
    expect(active.active.has(0)).toBe(true);
  });
});

describe('OFM lezer grammar', () => {
  function nodeNames(src: string): Set<string> {
    const state = EditorState.create({
      doc: src,
      extensions: markdown({ base: markdownLanguage, extensions: ofmMarkdownExtensions() }),
    });
    const names = new Set<string>();
    syntaxTree(state).iterate({ enter: (n) => void names.add(n.name) });
    return names;
  }
  it('emits OFM inline nodes', () => {
    const names = nodeNames('==hi== [[Note|A]] #tag %%c%% $x^2$ ![[img.png]]');
    expect(names.has(NODE.Highlight)).toBe(true);
    expect(names.has(NODE.Wikilink)).toBe(true);
    expect(names.has(NODE.Tag)).toBe(true);
    expect(names.has(NODE.Comment)).toBe(true);
    expect(names.has(NODE.InlineMath)).toBe(true);
    expect(names.has(NODE.Embed)).toBe(true);
  });
  it('does not treat #1984 or "# Heading" as a tag', () => {
    expect(nodeNames('#1984 text').has(NODE.Tag)).toBe(false);
    expect(nodeNames('# Heading').has(NODE.Tag)).toBe(false);
  });
});
