/**
 * W5b graph — unit coverage for the parts that don't need a browser:
 * graph-data derivation from cache fixtures, the metadata-only filter/query
 * matcher, local-graph BFS depth, and graph.json round-trip. Force layout +
 * canvas rendering are verified by browser QA (see .build/reports/w5b-graph.md).
 */
import { describe, expect, it } from 'vitest';
import type { App } from '@/core/types';
import { MemoryVaultAdapter } from '@/core/vault/memory-adapter';
import { VaultImpl } from '@/core/vault/vault';
import { MetadataCacheImpl } from '@/core/metadata/cache';
import {
  buildGraphData,
  compileGraphQuery,
  type GraphData,
  type MatchCtx,
} from '../graph-data';
import {
  DEFAULT_GRAPH_SETTINGS,
  hexToRgbInt,
  rgbIntToHex,
  settingsFromJson,
  toGraphJsonPatch,
  type GraphSettings,
} from '../graph-json';
import type { GraphJson } from '../graph-data';

async function makeApp(files: Record<string, string>): Promise<App> {
  const vault = new VaultImpl(new MemoryVaultAdapter('t', files));
  await vault.load();
  const cache = new MetadataCacheImpl(vault);
  await cache.initialize();
  return {
    vault,
    metadataCache: cache,
    settings: { app: { userIgnoreFilters: [] } },
  } as unknown as App;
}

const FIXTURE: Record<string, string> = {
  'Welcome.md': '---\naliases: [Home]\n---\n[[A]] [[B]] [[C]] [[D]] [[Roadmap 2027]] ![[logo.svg]]\n',
  'A.md': '[[Welcome]]\n',
  'B.md': '#fable/guide\n[[Welcome]]\n',
  'C.md': '#fable/guide\n[[A]]\n',
  'D.md': '# D\n',
  'Lonely.md': '# no links here\n',
  'Attachments/logo.svg': '<svg></svg>\n',
  'Chain/Chain1.md': '[[Chain2]]\n',
  'Chain/Chain2.md': '[[Chain3]]\n',
  'Chain/Chain3.md': '# end\n',
};

const ids = (d: GraphData): Set<string> => new Set(d.nodes.map((n) => n.id));
const hasEdge = (d: GraphData, s: string, t: string): boolean => d.edges.some((e) => e.source === s && e.target === t);
const degreeOf = (d: GraphData, id: string): number =>
  d.edges.reduce((n, e) => n + (e.source === id ? 1 : 0) + (e.target === id ? 1 : 0), 0);

describe('buildGraphData — nodes & edges', () => {
  it('builds note nodes, resolved-link edges and ghost nodes by default', async () => {
    const app = await makeApp(FIXTURE);
    const d = buildGraphData(app, {});

    // notes present, attachment/tag hidden by default
    expect(ids(d).has('Welcome.md')).toBe(true);
    expect(ids(d).has('Attachments/logo.svg')).toBe(false);
    expect([...ids(d)].some((id) => id.startsWith('tag:'))).toBe(false);

    // resolved edges
    expect(hasEdge(d, 'Welcome.md', 'A.md')).toBe(true);
    expect(hasEdge(d, 'A.md', 'Welcome.md')).toBe(true);

    // ghost node for the unresolved [[Roadmap 2027]]
    expect(ids(d).has('ghost:roadmap 2027')).toBe(true);
    expect(hasEdge(d, 'Welcome.md', 'ghost:roadmap 2027')).toBe(true);
  });

  it('sizes the hub note largest (highest degree) and weights by inbound refs', async () => {
    const app = await makeApp(FIXTURE);
    const d = buildGraphData(app, {});
    const welcomeDegree = degreeOf(d, 'Welcome.md');
    for (const n of d.nodes) {
      if (n.id !== 'Welcome.md') expect(welcomeDegree).toBeGreaterThanOrEqual(degreeOf(d, n.id));
    }
    // inbound reference count = links from A and B
    expect(d.nodes.find((n) => n.id === 'Welcome.md')?.weight).toBe(2);
  });

  it('"Existing files only" (hideUnresolved) drops ghost nodes', async () => {
    const app = await makeApp(FIXTURE);
    const d = buildGraphData(app, { hideUnresolved: true });
    expect([...ids(d)].some((id) => id.startsWith('ghost:'))).toBe(false);
  });

  it('showAttachments adds attachment nodes and their edges', async () => {
    const app = await makeApp(FIXTURE);
    const d = buildGraphData(app, { showAttachments: true });
    expect(ids(d).has('Attachments/logo.svg')).toBe(true);
    expect(hasEdge(d, 'Welcome.md', 'Attachments/logo.svg')).toBe(true);
  });

  it('showTags adds tag hubs connected to their notes', async () => {
    const app = await makeApp(FIXTURE);
    const d = buildGraphData(app, { showTags: true });
    expect(ids(d).has('tag:#fable/guide')).toBe(true);
    expect(hasEdge(d, 'B.md', 'tag:#fable/guide')).toBe(true);
    expect(hasEdge(d, 'C.md', 'tag:#fable/guide')).toBe(true);
  });

  it('hides orphans when showOrphans is false', async () => {
    const app = await makeApp(FIXTURE);
    expect(ids(buildGraphData(app, {})).has('Lonely.md')).toBe(true);
    expect(ids(buildGraphData(app, { showOrphans: false })).has('Lonely.md')).toBe(false);
  });
});

describe('buildGraphData — search filter', () => {
  it('bare term keeps only matching file nodes', async () => {
    const app = await makeApp(FIXTURE);
    const d = buildGraphData(app, { filterQuery: 'welcome' });
    expect(ids(d).has('Welcome.md')).toBe(true);
    expect(ids(d).has('A.md')).toBe(false);
  });

  it('tag: filter keeps tagged notes (hierarchy-inclusive)', async () => {
    const app = await makeApp(FIXTURE);
    const d = buildGraphData(app, { filterQuery: 'tag:#fable' });
    expect(ids(d).has('B.md')).toBe(true);
    expect(ids(d).has('C.md')).toBe(true);
    expect(ids(d).has('Welcome.md')).toBe(false);
  });

  it('path: filter scopes to a folder', async () => {
    const app = await makeApp(FIXTURE);
    const d = buildGraphData(app, { filterQuery: 'path:Chain' });
    expect([...ids(d)].every((id) => id.startsWith('Chain/'))).toBe(true);
    expect(ids(d).size).toBe(3);
  });
});

describe('compileGraphQuery — boolean grammar', () => {
  const ctx = (over: Partial<MatchCtx>): MatchCtx => ({
    id: 'x',
    kind: 'note',
    labelLower: '',
    pathLower: '',
    nameLower: '',
    tags: [],
    ...over,
  });

  it('handles AND / OR / NOT / operators', () => {
    expect(compileGraphQuery('foo')(ctx({ labelLower: 'foobar' }))).toBe(true);
    expect(compileGraphQuery('foo bar')(ctx({ labelLower: 'foo only' }))).toBe(false);
    expect(compileGraphQuery('foo OR bar')(ctx({ labelLower: 'bar' }))).toBe(true);
    expect(compileGraphQuery('-foo')(ctx({ labelLower: 'bar' }))).toBe(true);
    expect(compileGraphQuery('-foo')(ctx({ labelLower: 'foo' }))).toBe(false);
    expect(compileGraphQuery('tag:#idea')(ctx({ tags: ['#idea/sub'] }))).toBe(true);
    expect(compileGraphQuery('path:work')(ctx({ pathLower: 'clients/work/note.md' }))).toBe(true);
    expect(compileGraphQuery('(foo OR bar) baz')(ctx({ labelLower: 'foo baz' }))).toBe(true);
    expect(compileGraphQuery('(foo OR bar) baz')(ctx({ labelLower: 'foo' }))).toBe(false);
  });
});

describe('buildGraphData — local graph BFS', () => {
  it('expands the correct nodes at depth 1 vs 2 (outgoing only)', async () => {
    const app = await makeApp(FIXTURE);
    const d1 = buildGraphData(app, { centerPath: 'Chain/Chain1.md', depth: 1, incoming: false, outgoing: true });
    expect(ids(d1)).toEqual(new Set(['Chain/Chain1.md', 'Chain/Chain2.md']));

    const d2 = buildGraphData(app, { centerPath: 'Chain/Chain1.md', depth: 2, incoming: false, outgoing: true });
    expect(ids(d2)).toEqual(new Set(['Chain/Chain1.md', 'Chain/Chain2.md', 'Chain/Chain3.md']));
  });

  it('respects incoming/outgoing toggles', async () => {
    const app = await makeApp(FIXTURE);
    // Welcome's inbound-only neighbourhood = notes linking TO it (A, B)
    const incoming = buildGraphData(app, { centerPath: 'Welcome.md', depth: 1, incoming: true, outgoing: false });
    expect(incoming.nodes.map((n) => n.id).sort()).toEqual(['A.md', 'B.md', 'Welcome.md']);

    // outgoing-only from Chain2 = Chain3 (Chain1 links to Chain2 but that's incoming)
    const outgoing = buildGraphData(app, { centerPath: 'Chain/Chain2.md', depth: 1, incoming: false, outgoing: true });
    expect(ids(outgoing)).toEqual(new Set(['Chain/Chain2.md', 'Chain/Chain3.md']));
  });
});

describe('graph.json round-trip', () => {
  it('reads defaults from null / empty', () => {
    expect(settingsFromJson(null)).toEqual({ ...DEFAULT_GRAPH_SETTINGS, colorGroups: [] });
  });

  it('round-trips known keys and color ints, ignoring junk', () => {
    const json: GraphJson = {
      'collapse-filter': true,
      search: 'path:Projects',
      showTags: true,
      hideUnresolved: true,
      colorGroups: [{ query: 'tag:#idea', color: { a: 1, rgb: 13193952 } }],
      showArrow: true,
      nodeSizeMultiplier: 1.5,
      repelStrength: 12,
      linkDistance: 220,
      // junk values must fall back to defaults, not crash
      showAttachments: 'yes' as unknown as boolean,
      linkStrength: 'x' as unknown as number,
      unknownFutureKey: { keep: true },
    };
    const s = settingsFromJson(json);
    expect(s.search).toBe('path:Projects');
    expect(s.showTags).toBe(true);
    expect(s.hideUnresolved).toBe(true);
    expect(s.collapseFilter).toBe(true);
    expect(s.showArrow).toBe(true);
    expect(s.nodeSizeMultiplier).toBe(1.5);
    expect(s.repelStrength).toBe(12);
    expect(s.linkDistance).toBe(220);
    expect(s.showAttachments).toBe(DEFAULT_GRAPH_SETTINGS.showAttachments); // junk -> default
    expect(s.linkStrength).toBe(DEFAULT_GRAPH_SETTINGS.linkStrength); // junk -> default
    expect(s.colorGroups).toEqual([{ query: 'tag:#idea', color: '#c952e0' }]); // 13193952 = 0xC952E0

    const patch = toGraphJsonPatch(s, 0.5);
    expect(patch['collapse-filter']).toBe(true);
    expect(patch['search']).toBe('path:Projects');
    expect(patch['hideUnresolved']).toBe(true);
    expect(patch['scale']).toBe(0.5);
    expect(patch['colorGroups']).toEqual([{ query: 'tag:#idea', color: { a: 1, rgb: 13193952 } }]);
    // only known keys are written (unknown keys are preserved by mergeSave, not here)
    expect('unknownFutureKey' in patch).toBe(false);
  });

  it('converts colors between 24-bit int and hex', () => {
    expect(rgbIntToHex(13193952)).toBe('#c952e0'); // 13193952 === 0xC952E0
    expect(hexToRgbInt('#c952e0')).toBe(13193952);
    expect(rgbIntToHex(0xff0000)).toBe('#ff0000');
    expect(hexToRgbInt('#fff')).toBe(0xffffff);
  });
});

function _typeGuard(s: GraphSettings): void {
  // compile-time: DEFAULT settings satisfy GraphSettings
  void s;
}
_typeGuard(DEFAULT_GRAPH_SETTINGS);
