/**
 * QA-COMPAT torture harness — adversarial Obsidian-compatibility tests over an
 * on-disk real-Obsidian-style vault at .build/qa/torture-vault/.
 *
 * Expected values are hand-derived from the fixtures (NOT from running the code
 * first). `it()` = behavior that already conforms (regression lock). `it.fails()`
 * = a confirmed divergence documented in .build/qa/bugs-compat.md (QC-N); it
 * passes today BECAUSE the assertion inside fails, and will START failing once
 * the bug is fixed — signalling the fixer to convert it to a plain `it()`.
 *
 * This file + the torture vault are the ONLY QA-COMPAT app-tree additions and
 * touch no product code.
 */
import { describe, expect, it, beforeAll } from 'vitest';
import type { TFile } from '@/core/types';
import { createApp } from '@/core/app';
import { MemoryVaultAdapter } from '@/core/vault/memory-adapter';
import { VaultConfigStore } from '@/core/settings/config-store';
import { SettingsStoreImpl } from '@/core/settings/settings-store';
import { PropertyTypesRegistry, inferPropertyType } from '@/core/metadata/types-registry';
import { parseCanvas, serializeCanvas } from '@/features/canvas/canvas-format';
import { stripFrontmatter, frontmatterLineCount, toggleTaskInText } from '@/editor/reading/renderer';
import { loadTortureVault, loadSeed, tick } from './_dump';

const tf = (path: string): TFile => ({ path }) as TFile;

let V: Awaited<ReturnType<typeof loadTortureVault>>;
beforeAll(async () => {
  V = await loadTortureVault();
});

/** Fresh, fully-wired app (vault+cache+settings) for mutating write-back tests. */
async function freshApp() {
  const app = createApp(new MemoryVaultAdapter('Torture', loadSeed()));
  await app.settings.load();
  await app.vault.load();
  await app.metadataCache.initialize();
  return app;
}

/* ========================================================================== *
 * SECTION A — parse / index conformance (the metadata cache is the truth)
 * ========================================================================== */

describe('A. vault ingest', () => {
  it('loads 30 markdown notes + canvas + base + attachments', () => {
    expect(V.vault.getMarkdownFiles().length).toBe(30);
    expect(V.vault.getFileByPath('Board.canvas')).not.toBeNull();
    expect(V.vault.getFileByPath('Sample.base')).not.toBeNull();
    expect(V.vault.getFileByPath('Attachments/photo.png')).not.toBeNull();
    expect(V.vault.getFileByPath('émojis 🎉/深い/もっと深い/deep.md')).not.toBeNull();
  });

  it('every note parses without throwing and yields sections', () => {
    for (const f of V.vault.getMarkdownFiles()) {
      const meta = V.cache.getFileCache(f);
      expect(meta, `no cache for ${f.path}`).not.toBeNull();
      expect((meta?.sections ?? []).length, `no sections in ${f.path}`).toBeGreaterThan(0);
    }
  });
});

describe('A. tags (digest-core §5)', () => {
  it('#Heading-no-space is a TAG; #1984 is not; #y1984 is', () => {
    const tags = V.cache.getCache('Headings and Tags.md')?.tags?.map((t) => t.tag) ?? [];
    expect(tags).toContain('#Heading-no-space');
    expect(tags).toContain('#y1984');
    expect(tags).not.toContain('#1984');
  });

  it('emoji + unicode tags index; pure-numeric excluded (§5.2)', () => {
    const all = new Set(V.cache.getAllTags().map((t) => t.tag));
    expect(all).toContain('#🎉party');
    expect(all).toContain('#café');
    expect(all).toContain('#日本語');
    expect(all).toContain('#4chan'); // has letters
    expect(all).toContain('#a1b2');
    expect(all).not.toContain('#2024'); // pure numeric
  });

  it('nested-tag search is hierarchy-inclusive (§5.4)', () => {
    const inbox = V.cache.getFilesWithTag('#inbox');
    expect(inbox).toContain('Headings and Tags.md');
    expect(inbox).toContain('Nested Tags.md');
    // parent matches the children #inbox/processing + #inbox/to-read
    expect(V.cache.getFilesWithTag('#inbox/processing')).toContain('Nested Tags.md');
  });

  it('tags property unions with inline tags (§5.5)', () => {
    // Nested Tags.md: frontmatter tags:[inbox/to-read] + inline #inbox etc.
    expect(V.cache.getFilesWithTag('#inbox/to-read')).toContain('Nested Tags.md');
    // CRLF Note frontmatter tag + inline body tag both indexed
    expect(V.cache.getFilesWithTag('#crlf')).toContain('CRLF Note.md');
    expect(V.cache.getFilesWithTag('#crlfbody')).toContain('CRLF Note.md');
  });

  it('a #hashtag inside a Text property does NOT create a tag (§4.2)', () => {
    expect(V.cache.getFilesWithTag('#should-not-be-a-tag')).toEqual([]);
  });
});

describe('A. links / resolution (digest-core §3)', () => {
  it('case-insensitive resolution: 4 differently-cased links → one file (§3.6)', () => {
    expect(V.cache.resolvedLinks['Case Links.md']?.['Case/Note A.md']).toBe(4);
  });

  it('aliases resolve as link targets + backlinks (§3.2)', () => {
    expect(V.cache.getFirstLinkpathDest('Woofer', 'Aliases Consumer.md')?.path).toBe(
      'Aliases Source.md',
    );
    expect(V.cache.resolvedLinks['Aliases Consumer.md']?.['Aliases Source.md']).toBe(2);
    expect([...V.cache.getBacklinksForFile(tf('Aliases Source.md')).keys()]).toContain(
      'Aliases Consumer.md',
    );
  });

  it('table-cell wikilink with escaped pipe splits target/alias (§3.2)', () => {
    const links = V.cache.getCache('Tables.md')?.links ?? [];
    const home = links.find((l) => l.link === 'Basics');
    expect(home?.displayText).toBe('Home');
    expect(V.cache.resolvedLinks['Tables.md']?.['Basics.md']).toBe(1);
  });

  it('quoted frontmatter wikilinks index as real links (§4.4)', () => {
    const r = V.cache.resolvedLinks['Quoted FM Links.md'] ?? {};
    expect(r['Basics.md']).toBe(1); // source: "[[Basics]]" (Text prop)
    expect(r['Links.md']).toBe(1); // seealso list item
    expect(r['Embeds.md']).toBe(1);
  });

  it('unresolved (ghost) links are tracked separately (§3.6)', () => {
    const u = V.cache.unresolvedLinks['Unresolved.md'] ?? {};
    expect(u['Ghost Note']).toBe(1);
    expect(u['Nowhere']).toBe(1); // [[Nowhere#Section]] -> path Nowhere
    expect(u['No Such Image.png']).toBe(1); // ghost embed
  });

  it('block ids attach on paragraph / blockquote / list / table (§2.3)', () => {
    const blocks = V.cache.getCache('Block Refs.md')?.blocks ?? {};
    expect(Object.keys(blocks).sort()).toEqual(['bq-id', 'li-item', 'para-id', 'tbl-id']);
  });

  it('embeds resolve incl. sized image, block, and canvas-with-extension (§3.5)', () => {
    const r = V.cache.resolvedLinks['Embeds.md'] ?? {};
    expect(r['Basics.md']).toBe(2); // ![[Basics]] + ![[Basics#Emphasis]]
    expect(r['Attachments/fable-logo.svg']).toBe(3); // plain + |200 + |100x80
    expect(r['Board.canvas']).toBe(1); // canvas needs its extension
  });

  it('unicode folders/names + deep nesting resolve (§2.1 vault model)', () => {
    expect(V.cache.resolvedLinks['émojis 🎉/深い/もっと深い/deep.md']?.['émojis 🎉/日本語ノート.md']).toBe(1);
  });

  it('Links.md: all link forms resolve; %20 decoded; external/URI excluded (§3.1)', () => {
    const r = V.cache.resolvedLinks['Links.md'] ?? {};
    // [[Basics]] + [[Basics|alias]] + [[Basics#Emphasis]] + [[Basics#Emphasis#Code]] + [plain](Basics.md)
    expect(r['Basics.md']).toBe(5);
    expect(r['Lists and Tasks.md']).toBe(1); // block ref [[...#^listid]]
    expect(r['Case/Note A.md']).toBe(1); // path link
    expect(r['Frontmatter Types.md']).toBe(1); // [encoded](Frontmatter%20Types.md) URL-decoded
    expect(r['Links.md']).toBe(1); // [[#Linking]] self heading link
    // https:// autolink and obsidian:// URI must NOT appear as internal links
    expect(V.cache.unresolvedLinks['Links.md']).toBeUndefined();
  });
});

describe('A. code / comment masking (digest-core §3.8 "links in code do not appear")', () => {
  it('fenced code + inline code + %%comments%% are masked', () => {
    const cc = V.cache.getCache('Code and Comments.md');
    const tags = cc?.tags?.map((t) => t.tag) ?? [];
    const links = cc?.links?.map((l) => l.link) ?? [];
    expect(links).not.toContain('NotALink in code'); // fenced js
    expect(links).not.toContain('StillNotALink'); // inline code
    expect(links).not.toContain('HiddenLink'); // inline comment
    expect(links).not.toContain('CommentLink'); // block comment
    expect(tags).not.toContain('#hiddentag');
    expect(tags).not.toContain('#commenttag');
    // the real link after the comments IS indexed
    expect(V.cache.resolvedLinks['Code and Comments.md']?.['Basics.md']).toBe(1);
  });
});

describe('A. frontmatter / properties (digest-core §4)', () => {
  it('all 7 value types parse; unquoted number vs quoted-string distinguished', () => {
    const fm = V.cache.getCache('Frontmatter Types.md')?.frontmatter ?? {};
    expect(fm['year']).toBe(1977); // number
    expect(fm['quoted_number']).toBe('1977'); // quoted -> text
    expect(fm['favorite']).toBe(true); // checkbox
    expect(fm['release']).toBe('1977-05-25'); // date
    expect(fm['screening']).toBe('2020-08-21T10:30:00'); // datetime
    expect(fm['cast']).toEqual(['Mark Hamill', 'Harrison Ford']); // multitext
  });

  it('type inference matches the seven tokens', () => {
    expect(inferPropertyType('year', 1977)).toBe('number');
    expect(inferPropertyType('quoted_number', '1977')).toBe('text');
    expect(inferPropertyType('favorite', true)).toBe('checkbox');
    expect(inferPropertyType('release', '1977-05-25')).toBe('date');
    expect(inferPropertyType('screening', '2020-08-21T10:30:00')).toBe('datetime');
    expect(inferPropertyType('cast', ['a', 'b'])).toBe('multitext');
    expect(inferPropertyType('tags', ['a'])).toBe('tags'); // reserved
    expect(inferPropertyType('aliases', ['a'])).toBe('aliases'); // reserved
  });
});

describe('A. CRLF handling', () => {
  it('CRLF note parses: frontmatter, heading, link, tags all indexed', () => {
    expect(V.cache.getCache('CRLF Note.md')?.headings?.[0]?.heading).toBe('CRLF Note');
    expect(V.cache.resolvedLinks['CRLF Note.md']?.['Basics.md']).toBe(1);
  });
});

/* ========================================================================== *
 * SECTION B — CONFIRMED BUGS (each locks a QC-N; passes while the bug lives)
 * ========================================================================== */

describe('B. BUGS (it.fails locks each until fixed)', () => {
  // ---- QC-1: links AND tags on ATX heading lines are indexed (FIXED) ------
  it('QC-1a: a [[wikilink]] inside a heading line is indexed', () => {
    // `# See also [[Basics]]` — Basics MUST be an outgoing/resolved link.
    expect(V.cache.resolvedLinks['Heading Constructs.md']?.['Basics.md']).toBe(1);
  });
  it('QC-1b: a #tag inside a heading line is indexed', () => {
    // `## Tagged heading #headingtag`
    expect(V.cache.getFilesWithTag('#headingtag')).toContain('Heading Constructs.md');
  });
  it('QC-1 evidence: body link/tag on the SAME note DO index (isolates the heading defect)', () => {
    expect(V.cache.resolvedLinks['Heading Constructs.md']?.['Lists and Tasks.md']).toBe(1);
    expect(V.cache.getFilesWithTag('#bodytag')).toContain('Heading Constructs.md');
  });

  // ---- QC-2: indented (4-space) code blocks are masked (FIXED) -----------
  it('QC-2a: a wikilink inside an INDENTED code block is NOT indexed', () => {
    // `    indented code block [[AlsoNotALink]] #notag`
    expect(V.cache.unresolvedLinks['Code and Comments.md']?.['AlsoNotALink']).toBeUndefined();
  });
  it('QC-2b: a #tag inside an INDENTED code block is NOT indexed', () => {
    expect(V.cache.getAllTags().some((t) => t.tag === '#notag')).toBe(false);
  });

  // ---- QC-5: UTF-8 BOM no longer defeats frontmatter parsing (FIXED) ------
  it('QC-5: a BOM-prefixed note still parses its YAML frontmatter', () => {
    // BOM Note.md begins with EF BB BF then `---`. Its tags/aliases must index.
    expect(V.cache.getCache('BOM Note.md')?.frontmatter?.['title']).toBe('BOM Note');
  });
  it('QC-5 evidence: frontmatter tag + alias of the BOM note now index', () => {
    expect(V.cache.getFilesWithTag('#bommed')).toContain('BOM Note.md'); // was []
    expect(V.cache.getFirstLinkpathDest('BOM Alias', 'Links.md')?.path).toBe('BOM Note.md'); // was null
    // …and the BODY still parses (BOM stripped as an encoding artifact, not content)
    expect(V.cache.getCache('BOM Note.md')?.headings?.[0]?.heading).toBe('BOM Note');
  });

  // ---- QC-6: [[#Heading]] self-link no longer emits a phantom tag (FIXED) -
  it('QC-6: a [[#Heading]] self-link does NOT create a tag', () => {
    // Links.md has `[[#Linking]]` and no `#Linking` tag anywhere.
    expect(V.cache.getAllTags().some((t) => t.tag === '#Linking')).toBe(false);
  });
});

/* ========================================================================== *
 * SECTION C — write-back fidelity (only intended bytes change)
 * ========================================================================== */

/** Indices of lines that differ between two texts. */
function changedLines(before: string, after: string): number[] {
  const a = before.split('\n');
  const b = after.split('\n');
  const out: number[] = [];
  for (let i = 0; i < Math.max(a.length, b.length); i++) if (a[i] !== b[i]) out.push(i);
  return out;
}

describe('C. rename rewrites links (digest-core §3.7)', () => {
  it('rewrites every link form incl. table-escaped-pipe + frontmatter + markdown link', async () => {
    const app = await freshApp();
    const before = await app.vault.read(app.vault.getFileByPath('Rename Source.md')!);
    await app.vault.rename(app.vault.getFileByPath('Rename Target.md')!, 'Renamed Target.md');
    await tick();
    const after = await app.vault.read(app.vault.getFileByPath('Rename Source.md')!);

    expect(after).toContain('[[Renamed Target]]'); // plain wikilink
    expect(after).toContain('[[Renamed Target|call me RT]]'); // aliased
    expect(after).toContain('[[Renamed Target#Rename Target]]'); // heading subpath kept
    expect(after).toContain('[[Renamed Target\\|In Table]]'); // TABLE escaped pipe preserved
    expect(after).toContain('[md](Renamed%20Target.md)'); // markdown link re-encoded
    expect(after).toContain('ref: "[[Renamed Target]]"'); // frontmatter quoted link
    expect(after).not.toContain('[[Rename Target'); // no stale target remains

    // ONLY the six link-bearing lines changed (hand-derived from the fixture):
    // 2 = frontmatter ref, 6..10 = plain/aliased/heading/table/markdown links.
    // Line 4 ("# Rename Source") and all other prose lines are byte-identical.
    expect(changedLines(before, after)).toEqual([2, 6, 7, 8, 9, 10]);
  });
});

describe('C. frontmatter edit re-indexes (digest-core §4)', () => {
  it('a surgical property edit changes one line and re-indexes the value', async () => {
    const app = await freshApp();
    const file = app.vault.getFileByPath('Frontmatter Types.md')!;
    const before = await app.vault.read(file);
    await app.vault.process(file, (t) => t.replace('year: 1977', 'year: 2001'));
    await tick();
    const after = await app.vault.read(app.vault.getFileByPath('Frontmatter Types.md')!);
    expect(changedLines(before, after)).toEqual([
      before.split('\n').findIndex((l) => l === 'year: 1977'),
    ]);
    expect(app.metadataCache.getCache('Frontmatter Types.md')?.frontmatter?.['year']).toBe(2001);
  });
});

describe('C. canvas node move (digest-ui §7.6 — preserve unknown fields on round-trip)', () => {
  it('parse→serialize is byte-identical for a Fable-format canvas', async () => {
    const raw = await V.vault.read(V.vault.getFileByPath('Board.canvas')!);
    expect(serializeCanvas(parseCanvas(raw))).toBe(raw);
  });

  it('moving one node changes only x/y and preserves unknown keys at every level', async () => {
    const raw = await V.vault.read(V.vault.getFileByPath('Board.canvas')!);
    const data = parseCanvas(raw);
    const node = data.nodes.find((n) => n.id === 'text1')!;
    node.x = -100;
    node.y = -40;
    const after = serializeCanvas(data);
    const changed = changedLines(raw, after);
    // exactly the two lines holding text1's x and y
    expect(changed.length).toBe(2);
    // unknown keys at node / edge / top level survive
    expect(after).toContain('"customNodeKey": "keepme"');
    expect(after).toContain('"unknownLinkFlag": true');
    expect(after).toContain('"customEdgeKey": 42');
    expect(after).toContain('"customTopLevel"');
    expect(after).toContain('"metadataVersion": 1');
    // preset + hex colors both round-trip verbatim
    expect(after).toContain('"color": "4"');
    expect(after).toContain('"color": "#8844ff"');
    expect(after).toContain('"color": "#00ff00"');
  });
});

describe('C. formatting churn on foreign-formatted files', () => {
  // QC-8: a .canvas not already in Fable's 2-space format (here: tab-indented,
  // the shape real Obsidian is observed to write) is wholesale-reformatted by
  // the first node move — every line churns, violating "only intended bytes".
  it.fails('QC-8: moving a node in a tab-indented canvas only touches x/y lines', async () => {
    const raw = await V.vault.read(V.vault.getFileByPath('BoardTabs.canvas')!);
    const data = parseCanvas(raw);
    data.nodes[0]!.x = 10;
    const after = serializeCanvas(data);
    expect(changedLines(raw, after).length).toBeLessThanOrEqual(2); // FAILS: full reformat
  });

  it('QC-8 evidence: tab-indented canvas does not survive parse→serialize', async () => {
    const raw = await V.vault.read(V.vault.getFileByPath('BoardTabs.canvas')!);
    expect(serializeCanvas(parseCanvas(raw))).not.toBe(raw); // reformats even w/o edits
  });

  // QC-9 (FIXED): CM6's Text is LF-only, so the editor remembers a
  // consistently-CRLF file's ending (line-endings.ts) and restores it on save —
  // untouched lines stay byte-identical instead of the whole file flipping to LF.
  it('QC-9: a CRLF note round-trips the editor buffer byte-identically', async () => {
    const { EditorState } = await import('@codemirror/state');
    const { detectLineEnding, applyLineEnding } = await import('@/editor/cm/line-endings');
    const crlf = await V.vault.read(V.vault.getFileByPath('CRLF Note.md')!);
    expect(crlf).toContain('\r\n'); // fixture sanity
    const eol = detectLineEnding(crlf);
    const bufferText = EditorState.create({ doc: crlf }).doc.toString(); // CM normalizes to LF
    const saved = applyLineEnding(bufferText, eol); // save-time restore
    expect(saved).toBe(crlf);
  });
});

describe('C. checkbox toggle in Reading view', () => {
  // QC-3 (FIXED): the reading renderer offsets a task's body-relative markdown-it
  // map by the stripped frontmatter line count, so the data-line is the EXACT
  // full-file source line and the write-back lands on the clicked task.
  it('QC-3: reading-view task data-line points at the task line in the full file', () => {
    const full = [
      '---',
      'title: T',
      'tags:',
      '  - x',
      '---',
      '# Heading',
      '',
      '- [ ] first task',
      '- [ ] second task',
      '',
    ].join('\n');
    // The renderer feeds stripFrontmatter(text) to markdown-it; the task's
    // body-relative map is corrected to a full-file line by + the frontmatter
    // line count. That is exactly what the checkbox data-line carries.
    const bodyLines = stripFrontmatter(full).split('\n');
    const bodyTaskLine = bodyLines.findIndex((l) => /^- \[ \]/.test(l));
    const dataLine = bodyTaskLine + frontmatterLineCount(full);
    expect(full.split('\n')[dataLine]).toBe('- [ ] first task');
    // Toggling that line checks exactly the clicked task…
    const after = toggleTaskInText(full, dataLine, true);
    expect(after.split('\n')[dataLine]).toBe('- [x] first task');
    // …and leaves the OTHER task (and the frontmatter) untouched.
    expect(after.split('\n')[8]).toBe('- [ ] second task');
    expect(after.split('\n')[2]).toBe('tags:');
  });

  it('QC-3 evidence: the frontmatter offset bridges body-relative to full-file line', () => {
    const full = ['---', 'title: T', 'tags:', '  - x', '---', '# H', '', '- [ ] task', ''].join('\n');
    const bodyLine = stripFrontmatter(full)
      .split('\n')
      .findIndex((l) => /^- \[ \]/.test(l));
    // body-relative index ALONE lands on a frontmatter line (the old off-by-N bug)…
    expect(full.split('\n')[bodyLine]).toBe('tags:');
    // …but + the frontmatter offset lands exactly on the task line.
    expect(full.split('\n')[bodyLine + frontmatterLineCount(full)]).toBe('- [ ] task');
  });
});

/* ========================================================================== *
 * SECTION D — .obsidian settings read/write fidelity
 * ========================================================================== */

describe('D. app.json (digest-core §1.5 — only non-defaults; preserve unknown keys)', () => {
  it('preserves unknown keys and writes only the changed non-default', async () => {
    const adapter = new MemoryVaultAdapter('T', loadSeed());
    const config = new VaultConfigStore(adapter);
    const settings = new SettingsStoreImpl(config);
    await settings.load();
    await settings.updateApp({ readableLineLength: false });
    const raw = (await config.load<Record<string, unknown>>('app'))!;
    expect(raw['fableUnknownAppKey']).toBe('must-survive'); // unknown key survives
    expect(raw['readableLineLength']).toBe(false); // the change
    expect(raw['newLinkFormat']).toBeUndefined(); // default value not written
    expect(raw['attachmentFolderPath']).toBe('Attachments'); // non-default kept
  });
});

describe('D. appearance.json', () => {
  it('preserves unknown keys + theme mapping on an accent change', async () => {
    const adapter = new MemoryVaultAdapter('T', loadSeed());
    const config = new VaultConfigStore(adapter);
    const settings = new SettingsStoreImpl(config);
    await settings.load();
    expect(settings.appearance.baseColorScheme).toBe('dark'); // theme:"obsidian" -> dark
    await settings.updateAppearance({ accentColor: '#112233' });
    const raw = (await config.load<Record<string, unknown>>('appearance'))!;
    expect(raw['fableUnknownAppearanceKey']).toEqual({ keep: true });
    expect(raw['theme']).toBe('obsidian');
    expect(raw['accentColor']).toBe('#112233');
  });

  // QC-7: a one-field change now writes only meaningful, non-default keys
  // (write-conservative like app.json) instead of dumping the whole internal
  // appearance object (empty-string fonts, Fable-only keys) into the file (FIXED).
  it('QC-7: changing only accentColor should not introduce unrelated keys', async () => {
    const adapter = new MemoryVaultAdapter('T', loadSeed());
    const config = new VaultConfigStore(adapter);
    const settings = new SettingsStoreImpl(config);
    await settings.load();
    await settings.updateAppearance({ accentColor: '#112233' });
    const raw = (await config.load<Record<string, unknown>>('appearance'))!;
    expect(raw['interfaceFontFamily']).toBeUndefined(); // empty (default) -> not written
    expect(raw['showViewHeader']).toBeUndefined(); // Fable-internal key -> not written
  });

  it('QC-7 evidence: empty-string font keys + default internal keys are NOT emitted', async () => {
    const adapter = new MemoryVaultAdapter('T', loadSeed());
    const config = new VaultConfigStore(adapter);
    const settings = new SettingsStoreImpl(config);
    await settings.load();
    await settings.updateAppearance({ accentColor: '#112233' });
    const raw = (await config.load<Record<string, unknown>>('appearance'))!;
    expect('interfaceFontFamily' in raw).toBe(false);
    expect('textFontFamily' in raw).toBe(false);
    expect('showViewHeader' in raw).toBe(false);
    expect('showInlineTitle' in raw).toBe(false);
    // the meaningful change + the theme mapping ARE written
    expect(raw['accentColor']).toBe('#112233');
    expect(raw['theme']).toBe('obsidian');
  });
});

describe('D. core-plugins.json (digest-eco §1.1 — read BOTH shapes, write object)', () => {
  it('reads the legacy ARRAY and a listed plugin is enabled; writes the object shape', async () => {
    const adapter = new MemoryVaultAdapter('T', loadSeed());
    const config = new VaultConfigStore(adapter);
    const settings = new SettingsStoreImpl(config);
    await settings.load();
    expect(settings.isCorePluginEnabled('file-explorer')).toBe(true); // listed
    await settings.setCorePlugin('templates', true);
    const raw = await config.load<unknown>('core-plugins');
    expect(Array.isArray(raw)).toBe(false); // now object shape
    expect((raw as Record<string, boolean>)['templates']).toBe(true);
  });

  // QC-4: the legacy array is the COMPLETE enabled set ("array of enabled ids
  // only" — digest-eco §1.1); omitted ids must read as disabled (FIXED).
  it('QC-4: a plugin omitted from the legacy array reads as DISABLED', async () => {
    const settings = new SettingsStoreImpl(new VaultConfigStore(new MemoryVaultAdapter('T', loadSeed())));
    await settings.load();
    // 'graph' and 'tag-pane' are deliberately NOT in the fixture's array.
    expect(settings.isCorePluginEnabled('graph')).toBe(false);
  });

  it('QC-4 evidence: array shape disables every omitted default-on plugin; lists stay enabled', async () => {
    const settings = new SettingsStoreImpl(new VaultConfigStore(new MemoryVaultAdapter('T', loadSeed())));
    await settings.load();
    expect(settings.isCorePluginEnabled('graph')).toBe(false); // omitted -> now disabled
    expect(settings.isCorePluginEnabled('tag-pane')).toBe(false); // omitted -> now disabled
    expect(settings.isCorePluginEnabled('templates')).toBe(false); // omitted + default-off
    expect(settings.isCorePluginEnabled('file-explorer')).toBe(true); // listed -> enabled
  });
});

describe('D. types.json / hotkeys.json / workspace.json / graph.json', () => {
  it('types.json exposes all 8 internal tokens', async () => {
    const config = new VaultConfigStore(new MemoryVaultAdapter('T', loadSeed()));
    const reg = new PropertyTypesRegistry();
    reg.load(await config.load('types'));
    expect(reg.getAssignedType('year')).toBe('number');
    expect(reg.getAssignedType('screening')).toBe('datetime');
    expect(reg.getAssignedType('favorite')).toBe('checkbox');
    expect(reg.getAssignedType('tags')).toBe('tags');
    expect(reg.getAssignedType('aliases')).toBe('aliases');
    expect(reg.getAssignedType('cssclasses')).toBe('multitext');
  });

  it('hotkeys.json round-trips and preserves foreign command ids on mergeSave', async () => {
    const config = new VaultConfigStore(new MemoryVaultAdapter('T', loadSeed()));
    const hk = (await config.load<Record<string, unknown>>('hotkeys'))!;
    expect(hk['editor:toggle-bold']).toEqual([{ modifiers: ['Mod'], key: 'B' }]);
    await config.mergeSave('hotkeys', { 'app:go-forward': [{ modifiers: ['Alt'], key: 'ArrowRight' }] });
    const after = (await config.load<Record<string, unknown>>('hotkeys'))!;
    expect(after['app:go-back']).toBeDefined(); // foreign id preserved
    expect(after['app:go-forward']).toBeDefined();
  });

  it('workspace.json + graph.json preserve unknown top-level keys on mergeSave', async () => {
    const config = new VaultConfigStore(new MemoryVaultAdapter('T', loadSeed()));
    await config.mergeSave('workspace', { active: 'leaf1' });
    expect((await config.load<Record<string, unknown>>('workspace'))!['fableUnknownWorkspaceKey']).toBe(
      'must-survive',
    );
    await config.mergeSave('graph', { scale: 2 });
    const g = (await config.load<Record<string, unknown>>('graph'))!;
    expect(g['fableUnknownGraphKey']).toBe(7);
    expect(g['scale']).toBe(2);
  });
});

/* ========================================================================== *
 * SECTION E — UNVERIFIED behaviors degrade safely (no crash / no mangling)
 * ========================================================================== */

describe('E. UNVERIFIED constructs degrade safely', () => {
  it('.base and BoardTabs.canvas are ignored gracefully (not markdown, no crash)', () => {
    expect(V.vault.getFileByPath('Sample.base')).not.toBeNull();
    expect(V.cache.getCache('Sample.base')).toBeNull(); // not scanned as markdown
    expect(() => parseCanvas('')).not.toThrow(); // empty canvas is valid
  });

  it('[[## header]] and [[^^block]] typing-affordance links do not crash the scanner', () => {
    // committed literally they degrade to a self-link / ghost, never throw
    expect(V.cache.getCache('Wikilink Edge.md')).not.toBeNull();
    expect(V.cache.unresolvedLinks['Wikilink Edge.md']?.['^^listid']).toBe(1);
  });

  it('escaped \\[[link]] and empty [[   ]] are ignored', () => {
    // only Basics (from [[Basics\|Aliased Home]]) + self-link resolve
    const r = V.cache.resolvedLinks['Wikilink Edge.md'] ?? {};
    expect(r['Basics.md']).toBe(1);
  });
});
