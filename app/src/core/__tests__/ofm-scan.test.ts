/**
 * OFM scanner fidelity — W3a. Every case here is a documented trap from
 * .build/digest-core §2/§3/§5. The scanner is the indexing TRUTH, so these are
 * the tightest correctness tests in the module.
 */
import { describe, expect, it } from 'vitest';
import { maskLine, scanMarkdown } from '../metadata/ofm-scan';

const tagNames = (t: string): string[] => (scanMarkdown(t).tags ?? []).map((x) => x.tag);
const linkTargets = (t: string): string[] => (scanMarkdown(t).links ?? []).map((l) => l.link);
const embedTargets = (t: string): string[] => (scanMarkdown(t).embeds ?? []).map((l) => l.link);

describe('headings vs tags (the space rule)', () => {
  it('# Heading with a space is a heading, not a tag', () => {
    const meta = scanMarkdown('# Real Heading\n');
    expect(meta.headings?.[0]).toMatchObject({ heading: 'Real Heading', level: 1 });
    expect(meta.tags ?? []).toHaveLength(0);
  });

  it('#Heading with no space is a TAG, not a heading', () => {
    const meta = scanMarkdown('#NotAHeading is text\n');
    expect(meta.headings ?? []).toHaveLength(0);
    expect(meta.tags?.[0]?.tag).toBe('#NotAHeading');
  });

  it('supports levels 1-6 and closing # runs', () => {
    expect(scanMarkdown('### Three\n').headings?.[0]).toMatchObject({ level: 3 });
    expect(scanMarkdown('## Closed ##\n').headings?.[0]).toMatchObject({ heading: 'Closed', level: 2 });
  });

  it('parses setext headings (=== h1, --- h2)', () => {
    const meta = scanMarkdown('Title One\n===\n\nTitle Two\n---\n');
    const hs = meta.headings ?? [];
    expect(hs).toEqual([
      expect.objectContaining({ heading: 'Title One', level: 1 }),
      expect.objectContaining({ heading: 'Title Two', level: 2 }),
    ]);
  });

  it('--- after a blank line is a thematic break, not a setext heading', () => {
    const meta = scanMarkdown('Para.\n\n---\n\nMore.\n');
    expect(meta.headings ?? []).toHaveLength(0);
  });
});

describe('tag character + numeric rules', () => {
  it('rejects all-numeric #1984 but accepts #y1984', () => {
    expect(tagNames('#1984 and #y1984\n')).toEqual(['#y1984']);
  });

  it('accepts camelCase / snake_case / kebab-case / nested', () => {
    expect(tagNames('#camelCase #snake_case #kebab-case #a/b/c\n')).toEqual([
      '#camelCase',
      '#snake_case',
      '#kebab-case',
      '#a/b/c',
    ]);
  });

  it('a tag terminates at the first disallowed char', () => {
    expect(tagNames('see #project. and #work, done\n')).toEqual(['#project', '#work']);
  });

  it('# mid-word is not a tag (needs line-start or whitespace before)', () => {
    expect(tagNames('email me at a#b please\n')).toEqual([]);
  });

  it('strips a trailing slash from a nested tag', () => {
    expect(tagNames('#inbox/ then text\n')).toEqual(['#inbox']);
  });

  it('accepts Unicode letters and emoji in tags (spec §5.2)', () => {
    expect(tagNames('#café and #idea/💡 done\n')).toEqual(['#café', '#idea/💡']);
  });
});

describe('inline code + comments are masked', () => {
  it('does not index a tag inside an inline code span', () => {
    expect(tagNames('Note: `#2026` alone is not a tag, but #y2026 is.\n')).toEqual(['#y2026']);
  });

  it('does not index a wikilink inside an inline code span', () => {
    expect(linkTargets('Escaped in code: `[[Getting Started\\|tour]]` but real [[Welcome]].\n')).toEqual([
      'Welcome',
    ]);
  });

  it('ignores tags/links inside an inline %%comment%%', () => {
    const meta = scanMarkdown('Before %%#hidden [[Hidden]]%% after #shown [[Shown]]\n');
    expect((meta.tags ?? []).map((t) => t.tag)).toEqual(['#shown']);
    expect((meta.links ?? []).map((l) => l.link)).toEqual(['Shown']);
  });

  it('ignores content inside a MULTI-LINE %% comment block', () => {
    const text = 'Start #a\n%%\n#hidden [[Hidden]]\n# Not A Heading\n%%\nEnd #b [[Real]]\n';
    const meta = scanMarkdown(text);
    expect((meta.tags ?? []).map((t) => t.tag)).toEqual(['#a', '#b']);
    expect((meta.links ?? []).map((l) => l.link)).toEqual(['Real']);
    expect((meta.headings ?? [])).toHaveLength(0);
  });

  it('keeps real content on the line that closes a comment', () => {
    expect(tagNames('%% opened\nstill in comment\nclosing %% now #live\n')).toEqual(['#live']);
  });
});

describe('escaping', () => {
  it('an escaped \\#tag is not a tag', () => {
    expect(tagNames('this \\#notag stays literal but #tag counts\n')).toEqual(['#tag']);
  });

  it('escaped wikilink/markdown brackets are not links', () => {
    expect(linkTargets('\\[\\[Not A Link\\]\\] and \\[label](Not.md) but [[Real]]\n')).toEqual([
      'Real',
    ]);
  });
});

describe('wikilinks, embeds, markdown links', () => {
  it('splits alias, keeps subpath, separates embeds from links', () => {
    const meta = scanMarkdown(
      '[[Note]] [[Note|Alias]] [[Note#Heading]] [[Note#^blk]] ![[Note]] ![[img.png|120]]\n',
    );
    expect((meta.links ?? []).map((l) => ({ link: l.link, d: l.displayText }))).toEqual([
      { link: 'Note', d: undefined },
      { link: 'Note', d: 'Alias' },
      { link: 'Note#Heading', d: undefined },
      { link: 'Note#^blk', d: undefined },
    ]);
    expect((meta.embeds ?? []).map((e) => e.link)).toEqual(['Note', 'img.png']);
    expect(meta.embeds?.[1]?.displayText).toBe('120');
  });

  it('subheading paths keep both # segments', () => {
    expect(linkTargets('[[Callouts Gallery#Built-in types#Warnings]]\n')).toEqual([
      'Callouts Gallery#Built-in types#Warnings',
    ]);
  });

  it('escaped pipe in a table cell still splits target and alias', () => {
    const meta = scanMarkdown('| [[Welcome to Fable\\|Home]] | x |\n');
    expect(meta.links?.[0]).toMatchObject({ link: 'Welcome to Fable', displayText: 'Home' });
  });

  it('indexes internal markdown links and ignores external ones', () => {
    const meta = scanMarkdown(
      '[tour](Getting%20Started.md) and [ext](https://example.com) and <https://bare.com>\n',
    );
    expect((meta.links ?? []).map((l) => l.link)).toEqual(['Getting Started.md']);
    expect(meta.links?.[0]?.displayText).toBe('tour');
  });

  it('ignores external markdown images but keeps their bang off the link list', () => {
    const meta = scanMarkdown('![100](https://example.com/x.png)\n');
    expect(meta.links ?? []).toHaveLength(0);
    expect(meta.embeds ?? []).toHaveLength(0);
  });

  it('self-heading link [[#Heading]] is kept', () => {
    expect(linkTargets('See [[#Section]] above\n')).toEqual(['#Section']);
  });
});

describe('fenced code blocks', () => {
  it('skips tags/links inside a ``` fence', () => {
    const text = 'before #a\n```\n#hidden [[Hidden]]\n```\nafter #b\n';
    const meta = scanMarkdown(text);
    expect((meta.tags ?? []).map((t) => t.tag)).toEqual(['#a', '#b']);
    expect(meta.links ?? []).toHaveLength(0);
  });

  it('requires the closing fence to be at least as long (nested fences)', () => {
    const text = '````\n```\n#stillcode [[Nope]]\n```\n````\nout #real\n';
    expect(tagNames(text)).toEqual(['#real']);
  });

  it('handles ~~~ tilde fences', () => {
    expect(tagNames('~~~\n#hidden\n~~~\n#real\n')).toEqual(['#real']);
  });
});

describe('block identifiers', () => {
  it('captures an end-of-line ^id on a paragraph', () => {
    const meta = scanMarkdown('A quotable line. ^my-block\n');
    expect(meta.blocks?.['my-block']).toBeDefined();
  });

  it('captures a standalone ^id line and attaches it to the previous block', () => {
    const meta = scanMarkdown('> a callout line\n> more\n\n^prime-invariant\n');
    expect(meta.blocks?.['prime-invariant']).toBeDefined();
  });

  it('does not treat a footnote ref [^1] or inline footnote ^[x] as a block id', () => {
    const meta = scanMarkdown('Text with a footnote[^1] and inline^[note].\n\n[^1]: def\n');
    expect(meta.blocks ?? {}).toEqual({});
  });
});

describe('list items + tasks', () => {
  it('captures task states including custom single chars', () => {
    const meta = scanMarkdown('- [ ] open\n- [x] done\n- [/] wip\n- [>] fwd\n- [-] cancel\n- [?] q\n');
    expect((meta.listItems ?? []).map((i) => i.task)).toEqual([' ', 'x', '/', '>', '-', '?']);
  });

  it('computes parent nesting by indentation', () => {
    const meta = scanMarkdown('- a\n    - b\n        - c\n- d\n');
    const items = meta.listItems ?? [];
    expect(items).toHaveLength(4);
    expect(items[0]?.parent).toBe(-1); // a top-level
    expect(items[1]?.parent).toBe(0); //  b under a
    expect(items[2]?.parent).toBe(1); //  c under b
    expect(items[3]?.parent).toBe(-1); // d top-level
  });

  it('handles ordered markers 1. and 1)', () => {
    const meta = scanMarkdown('1. first\n2) second\n');
    expect(meta.listItems).toHaveLength(2);
  });
});

describe('frontmatter', () => {
  it('parses frontmatter, records its position, and unions tags', () => {
    const text = '---\ntags: [alpha, inbox/deep]\naliases:\n  - Foo\nrelated: "[[Other]]"\n---\n\n#beta\n';
    const meta = scanMarkdown(text);
    expect(meta.frontmatter?.['tags']).toEqual(['alpha', 'inbox/deep']);
    expect(meta.frontmatterPosition?.start.line).toBe(0);
    expect((meta.frontmatterLinks ?? []).map((l) => l.link)).toEqual(['Other']);
    // inline tag after frontmatter is still scanned
    expect((meta.tags ?? []).map((t) => t.tag)).toEqual(['#beta']);
  });

  it('treats a --- fence at file top as frontmatter, not a thematic break', () => {
    const meta = scanMarkdown('---\nkey: value\n---\n\nbody\n');
    expect(meta.frontmatter?.['key']).toBe('value');
    expect((meta.sections ?? []).some((s) => s.type === 'thematicBreak')).toBe(false);
  });
});

describe('maskLine helper', () => {
  it('preserves length so offsets stay exact', () => {
    const { cleaned } = maskLine('a `code` b', false);
    expect(cleaned.length).toBe('a `code` b'.length);
    expect(cleaned).toBe('a        b');
  });

  it('carries an unterminated comment into the next line', () => {
    const first = maskLine('text %% open', false);
    expect(first.inComment).toBe(true);
    const second = maskLine('still hidden %% visible', first.inComment);
    expect(second.inComment).toBe(false);
    expect(second.cleaned.trimEnd().endsWith('visible')).toBe(true);
  });
});
