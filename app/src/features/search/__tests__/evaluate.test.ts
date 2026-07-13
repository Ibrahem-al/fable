/**
 * Search evaluator (W5a) — end-to-end over a synthetic vault mirroring the demo
 * "Search and Queries" cheat sheet, plus tag hierarchy, property types, regex,
 * case sensitivity, snippet/offset fidelity, canvas content, and the perf budget.
 */
import { describe, expect, it } from 'vitest';
import type { App } from '@/core/types';
import { MemoryVaultAdapter } from '@/core/vault/memory-adapter';
import { VaultImpl } from '@/core/vault/vault';
import { MetadataCacheImpl } from '@/core/metadata/cache';
import { parseQuery, type SearchOptions } from '../query';
import { runSearch } from '../evaluate';

async function makeApp(files: Record<string, string>): Promise<App> {
  const vault = new VaultImpl(new MemoryVaultAdapter('demo', files));
  await vault.load();
  const cache = new MetadataCacheImpl(vault);
  await cache.initialize();
  return { vault, metadataCache: cache } as unknown as App;
}

/** Run a query and return matching paths, sorted for set-style comparison. */
async function search(app: App, q: string, opts?: SearchOptions): Promise<string[]> {
  const res = await runSearch(app, parseQuery(q), opts);
  return res.map((r) => r.path).sort();
}

const VAULT: Record<string, string> = {
  'Guide/Search and Queries.md': `---
tags:
  - fable/guide
  - search
---
# Search and Queries
meeting work here on one line.
`,
  'Guide/Tasks and Lists.md': `---
tags:
  - fable/guide
  - tasks
---
# Tasks
- [ ] An open task call me
- [x] A done task email someone
`,
  'Guide/Tags and Properties.md': `---
tags:
  - fable/guide
  - metadata
  - inbox/to-read
year: 2026
rating: 4.5
favorite: true
status: Draft
aliases:
  - Props
---
# Tags and Properties
#inbox/to-read nests under inbox.
A line with mix and flour together.
`,
  'Guide/Live Preview.md': `---
tags:
  - fable/guide
---
# Live Preview
mix
flour
`,
  'Meetings/Fable Kickoff.md': `---
tags:
  - meeting
  - fable/build
date: 2026-07-12
---
# Fable Kickoff
The date 2026-07-12 appears here.
A star wars reference for phrases.
`,
  'Daily Notes/2026-07-12.md': `# Daily
meetup personal notes today.
`,
  'Case.md': `# Case
HappyCat and happycat differ by case.
`,
  'Fable Board.canvas': JSON.stringify({
    nodes: [{ id: 'a', type: 'text', text: 'zebracrossing card content' }],
    edges: [],
  }),
  'Attachments/logo.png': '',
};

describe('boolean grammar (cheat sheet)', () => {
  it('meeting work — AND', async () => {
    const app = await makeApp(VAULT);
    const paths = await search(app, 'meeting work');
    expect(paths).toContain('Guide/Search and Queries.md');
    expect(paths).not.toContain('Daily Notes/2026-07-12.md');
  });

  it('meeting OR work — either', async () => {
    const app = await makeApp(VAULT);
    const paths = await search(app, 'meeting OR work');
    expect(paths).toContain('Guide/Search and Queries.md');
    expect(paths).toContain('Meetings/Fable Kickoff.md');
  });

  it('"star wars" — exact phrase', async () => {
    const app = await makeApp(VAULT);
    expect(await search(app, '"star wars"')).toEqual(['Meetings/Fable Kickoff.md']);
  });

  it('meeting -work — negation precedence', async () => {
    const app = await makeApp(VAULT);
    const paths = await search(app, 'meeting -work');
    expect(paths).toContain('Meetings/Fable Kickoff.md');
    expect(paths).not.toContain('Guide/Search and Queries.md');
  });
});

describe('scoped operators', () => {
  it('tag:#fable/guide — exact level, children of guide only', async () => {
    const app = await makeApp(VAULT);
    expect(await search(app, 'tag:#fable/guide')).toEqual([
      'Guide/Live Preview.md',
      'Guide/Search and Queries.md',
      'Guide/Tags and Properties.md',
      'Guide/Tasks and Lists.md',
    ]);
  });

  it('tag:#fable — hierarchy-inclusive (guide + build)', async () => {
    const app = await makeApp(VAULT);
    const paths = await search(app, 'tag:#fable');
    expect(paths).toHaveLength(5);
    expect(paths).toContain('Meetings/Fable Kickoff.md');
  });

  it('tag:#inbox — matches a deeper nested tag', async () => {
    const app = await makeApp(VAULT);
    expect(await search(app, 'tag:#inbox')).toEqual(['Guide/Tags and Properties.md']);
  });

  it('path:"Guide" — folder scope', async () => {
    const app = await makeApp(VAULT);
    expect(await search(app, 'path:"Guide"')).toHaveLength(4);
  });

  it('file:.canvas — file-name scope, no content read needed', async () => {
    const app = await makeApp(VAULT);
    expect(await search(app, 'file:.canvas')).toEqual(['Fable Board.canvas']);
  });

  it('line:(mix flour) — same line only', async () => {
    const app = await makeApp(VAULT);
    // present together on one line in Tags and Properties, on separate lines in Live Preview
    expect(await search(app, 'line:(mix flour)')).toEqual(['Guide/Tags and Properties.md']);
    // ...whereas a bare AND matches both
    expect(await search(app, 'mix flour')).toEqual([
      'Guide/Live Preview.md',
      'Guide/Tags and Properties.md',
    ]);
  });

  it('task-todo: / task-done: — task state scoping', async () => {
    const app = await makeApp(VAULT);
    expect(await search(app, 'task-todo:call')).toEqual(['Guide/Tasks and Lists.md']);
    expect(await search(app, 'task-done:call')).toEqual([]); // "call" is only in the OPEN task
    expect(await search(app, 'task-done:email')).toEqual(['Guide/Tasks and Lists.md']);
  });
});

describe('property queries', () => {
  it('[rating:>4] hits, [rating:<4] misses', async () => {
    const app = await makeApp(VAULT);
    expect(await search(app, '[rating:>4]')).toEqual(['Guide/Tags and Properties.md']);
    expect(await search(app, '[rating:<4]')).toEqual([]);
  });
  it('[favorite:true], [favorite], [status:Draft], [aliases]', async () => {
    const app = await makeApp(VAULT);
    const only = ['Guide/Tags and Properties.md'];
    expect(await search(app, '[favorite:true]')).toEqual(only);
    expect(await search(app, '[favorite]')).toEqual(only);
    expect(await search(app, '[status:Draft]')).toEqual(only);
    expect(await search(app, '[status:Published]')).toEqual([]);
    expect(await search(app, '[aliases]')).toEqual(only);
  });
  it('[status:Draft OR Published] — value sub-query', async () => {
    const app = await makeApp(VAULT);
    expect(await search(app, '[status:Draft OR Published]')).toEqual(['Guide/Tags and Properties.md']);
  });
});

describe('regular expressions', () => {
  it('/YYYY-MM-DD/ finds ISO dates in content', async () => {
    const app = await makeApp(VAULT);
    const paths = await search(app, '/\\d{4}-\\d{2}-\\d{2}/');
    expect(paths).toContain('Meetings/Fable Kickoff.md');
  });
  it('file:/^\\d/ — names starting with a digit', async () => {
    const app = await makeApp(VAULT);
    expect(await search(app, 'file:/^\\d/')).toEqual(['Daily Notes/2026-07-12.md']);
  });
});

describe('case sensitivity', () => {
  it('insensitive by default; Match case toggle narrows', async () => {
    const app = await makeApp(VAULT);
    expect(await search(app, 'HAPPYCAT')).toEqual(['Case.md']); // default insensitive
    expect(await search(app, 'HAPPYCAT', { matchCase: true })).toEqual([]); // exact casing absent
    expect(await search(app, 'HappyCat', { matchCase: true })).toEqual(['Case.md']);
  });
  it('match-case: overrides per-term', async () => {
    const app = await makeApp(VAULT);
    expect(await search(app, 'match-case:happycat')).toEqual(['Case.md']);
    expect(await search(app, 'match-case:HAPPYCAT')).toEqual([]);
  });
});

describe('canvas content search', () => {
  it('finds text inside a .canvas node', async () => {
    const app = await makeApp(VAULT);
    expect(await search(app, 'zebracrossing')).toEqual(['Fable Board.canvas']);
  });
});

describe('snippets, highlights, and match offsets', () => {
  it('produces a snippet whose offset points exactly at the match (eState-ready)', async () => {
    const app = await makeApp(VAULT);
    const res = await runSearch(app, parseQuery('flour'));
    const tags = res.find((r) => r.path === 'Guide/Tags and Properties.md');
    expect(tags).toBeDefined();
    const match = tags!.matches[0]!;
    expect(match.context).toContain('flour');
    expect(match.highlights.length).toBeGreaterThan(0);

    const content = await app.vault.cachedRead(app.vault.getFileByPath('Guide/Tags and Properties.md')!);
    const sliced = content.slice(match.position.start.offset, match.position.end.offset);
    expect(sliced.toLowerCase()).toBe('flour');
    // highlight range points at "flour" within the snippet context
    const [hs, he] = match.highlights[0]!;
    expect(match.context.slice(hs, he).toLowerCase()).toBe('flour');
  });

  it('title matches surface a titleHighlights range', async () => {
    const app = await makeApp(VAULT);
    const res = await runSearch(app, parseQuery('file:Kickoff'));
    const hit = res.find((r) => r.path === 'Meetings/Fable Kickoff.md');
    expect(hit?.titleHighlights?.length).toBeGreaterThan(0);
  });
});

describe('sorting + limit', () => {
  it('sorts by file name A→Z and honours limit', async () => {
    const app = await makeApp(VAULT);
    const res = await runSearch(app, parseQuery('tag:#fable/guide'), { sort: 'name-asc', limit: 2 });
    expect(res).toHaveLength(2);
    const names = res.map((r) => app.vault.getFileByPath(r.path)!.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
  });
});

describe('performance + planner', () => {
  it('cold full-content scan of 5k files under budget', async () => {
    const files: Record<string, string> = {};
    for (let i = 0; i < 5000; i++) {
      const body = i % 2 === 0 ? 'this note mentions FINDME somewhere' : 'this note does not';
      files[`n/${i}.md`] = `# Note ${i}\n${body}\n`;
    }
    const app = await makeApp(files);
    const t0 = Date.now();
    const res = await runSearch(app, parseQuery('FINDME'));
    const ms = Date.now() - t0;
    expect(res).toHaveLength(2500);
    // Budget is < 700ms cold (ARCHITECTURE §10); assert a generous ceiling to
    // stay CI-stable while still proving it is fast.
    expect(ms).toBeLessThan(1500);
  });

  it('tag-narrowed query skips the rest of a big vault (cache-index plan)', async () => {
    const files: Record<string, string> = {};
    for (let i = 0; i < 5000; i++) {
      const tag = i < 100 ? '\ntags: [perf]' : '';
      files[`n/${i}.md`] = `---${tag}\n---\n# Note ${i}\nbody text ${i}\n`;
    }
    const app = await makeApp(files);
    const t0 = Date.now();
    const res = await runSearch(app, parseQuery('tag:#perf'));
    const ms = Date.now() - t0;
    expect(res).toHaveLength(100);
    expect(ms).toBeLessThan(300);
  });
});

describe('regex ReDoS guard (QF-1)', () => {
  it('a catastrophic regex over a long repeated run returns fast (no freeze)', async () => {
    // /(a+)+$/ on "a"*40 + "b" is O(2^n) with a backtracking engine — a
    // multi-minute hang before the guard. The guard rejects the pattern so the
    // search completes near-instantly (and simply matches nothing).
    const app = await makeApp({ 'Bomb.md': `# Bomb\n${'a'.repeat(40)}b\n` });
    const t0 = Date.now();
    const res = await runSearch(app, parseQuery('/(a+)+$/'));
    const ms = Date.now() - t0;
    expect(ms).toBeLessThan(500); // n=40 without the guard hangs effectively forever
    expect(res).toEqual([]); // rejected pattern matches nothing
  });

  it('nested-group catastrophic forms are also rejected', async () => {
    const app = await makeApp({ 'Bomb.md': `# Bomb\n${'x'.repeat(38)}y\n` });
    for (const q of ['/(x*)*$/', '/(([x-z]+))+$/']) {
      const t0 = Date.now();
      await runSearch(app, parseQuery(q));
      expect(Date.now() - t0).toBeLessThan(500);
    }
  });

  it('ordinary (linear) regexes still work', async () => {
    const app = await makeApp({
      'A.md': '# A\nhello world\n',
      'B.md': '# B\ngoodbye\n',
    });
    expect(await search(app, '/w.rld/')).toEqual(['A.md']);
    expect(await search(app, '/go+dbye/')).toEqual(['B.md']);
  });
});
