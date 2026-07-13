/**
 * Reading-view HTML output tests. markdown-it renders to a STRING, so the OFM
 * plugin set is fully testable in node without a DOM — asserting the frozen
 * MODULES §W3b DOM contract that Live Preview must also honor. Link resolution
 * runs against a real Vault + MetadataCache (memory adapter).
 */
import { describe, it, expect, beforeAll } from 'vitest';
import MarkdownIt from 'markdown-it';
import { MemoryVaultAdapter } from '@/core/vault/memory-adapter';
import { VaultImpl } from '@/core/vault/vault';
import { MetadataCacheImpl } from '@/core/metadata/cache';
import type { App } from '@/core/types';
import { installOfmPlugins } from '../reading/md-plugins';
import { stripFrontmatter } from '../reading/renderer';

let md: MarkdownIt;

const FILES: Record<string, string> = {
  'Welcome.md': '# Welcome\n',
  'Getting Started.md': '# Getting Started\n',
  'Guide/Live Preview.md': '# Live Preview\n\ntext ^live-preview-rule\n',
};

async function makeApp(): Promise<App> {
  const adapter = new MemoryVaultAdapter('t', FILES);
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

function render(src: string, sourcePath = 'note.md'): string {
  return md.render(src, { sourcePath });
}

beforeAll(async () => {
  const app = await makeApp();
  md = new MarkdownIt({ html: false, linkify: true, breaks: false });
  installOfmPlugins(md, app);
});

describe('wikilinks & aliases', () => {
  it('renders resolved internal links with data-href', () => {
    const html = render('See [[Welcome]].');
    expect(html).toContain('class="internal-link"');
    expect(html).toContain('data-href="Welcome"');
    expect(html).toContain('>Welcome<');
  });
  it('marks unresolved links', () => {
    expect(render('[[Roadmap 2027]]')).toContain('internal-link is-unresolved');
  });
  it('shows the alias, keeps the target in data-href', () => {
    const html = render('[[Welcome|Home]]');
    expect(html).toContain('data-href="Welcome"');
    expect(html).toContain('>Home<');
  });
  it('renders a heading link with a › separator', () => {
    expect(render('[[Live Preview#The rule]]')).toContain('Live Preview › The rule');
  });
});

describe('internal & external markdown links', () => {
  it('converts [t](Note.md) into an internal link', () => {
    const html = render('[go](Getting%20Started.md)');
    expect(html).toContain('class="internal-link"');
    expect(html).toContain('data-href="Getting Started"');
  });
  it('hardens external links', () => {
    const html = render('[x](https://example.com)');
    expect(html).toContain('external-link');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener nofollow"');
  });
});

describe('inline OFM', () => {
  it('highlight -> <mark>', () => {
    expect(render('==wow==')).toContain('<mark>wow</mark>');
  });
  it('tags -> a.tag with data-tag; #1984 is not a tag', () => {
    const html = render('#fable/guide and #camelCase');
    expect(html).toContain('data-tag="#fable/guide"');
    expect(html).toContain('class="tag"');
    expect(render('#1984 only')).not.toContain('class="tag"');
  });
  it('comments are hidden', () => {
    expect(render('before %%secret%% after')).not.toContain('secret');
  });
  it('inline & block math -> placeholders', () => {
    expect(render('$e^{i\\pi}$')).toContain('class="math math-inline"');
    expect(render('$$\nx=1\n$$')).toContain('class="math math-block"');
  });
  it('strips block-id anchors', () => {
    expect(render('some text ^my-id')).not.toContain('^my-id');
  });
});

describe('callouts', () => {
  it('renders callout DOM with data-callout + title', () => {
    const html = render('> [!tip] Pro tip\n> body');
    expect(html).toContain('class="callout"');
    expect(html).toContain('data-callout="tip"');
    expect(html).toContain('Pro tip');
    expect(html).toContain('callout-content');
  });
  it('honors fold suffix', () => {
    const html = render('> [!faq]- Hidden\n> body');
    expect(html).toContain('data-callout-fold="-"');
    expect(html).toContain('is-collapsed');
  });
  it('renders inner markdown (nesting)', () => {
    const html = render('> [!note] Outer\n> - a list item');
    expect(html).toContain('<li>a list item</li>');
  });
});

describe('tasks', () => {
  it('renders checkboxes with data-task/checked and strips the marker', () => {
    const html = render('- [ ] open\n- [x] done\n- [/] wip');
    expect(html).toContain('task-list-item-checkbox');
    expect(html).toContain('checked');
    expect(html).toContain('data-task="/"');
    expect(html).toContain('open</li>');
    expect(html).not.toContain('[ ] open');
  });
});

describe('embeds & images', () => {
  it('emits image embed placeholder with size', () => {
    const html = render('![[fable-logo.svg|120]]');
    expect(html).toContain('internal-embed image-embed');
    expect(html).toContain('data-src="fable-logo.svg"');
    expect(html).toContain('data-size="120"');
  });
  it('emits note embed placeholder', () => {
    expect(render('![[Welcome]]')).toContain('internal-embed');
  });
  it('sizes external images via alt token', () => {
    expect(render('![120](https://x/y.png)')).toContain('width="120"');
  });
});

describe('frontmatter stripping', () => {
  it('removes a leading YAML block so it never renders as HR + list', () => {
    expect(stripFrontmatter('---\ntitle: X\ntags: [a]\n---\n# Body\n')).toBe('# Body\n');
  });
  it('leaves content without frontmatter untouched', () => {
    expect(stripFrontmatter('# Body\n\n---\n')).toBe('# Body\n\n---\n');
    expect(stripFrontmatter('no fm here')).toBe('no fm here');
  });
});

describe('footnotes & query blocks', () => {
  it('renders footnote refs and a footnotes section', () => {
    const html = render('text[^1]\n\n[^1]: the note');
    expect(html).toContain('footnote-ref');
    expect(html).toContain('class="footnotes"');
    expect(html).toContain('the note');
  });
  it('renders inline footnotes (reading-only)', () => {
    const html = render('text^[inline note]');
    expect(html).toContain('footnote-ref');
    expect(html).toContain('inline note');
  });
});
