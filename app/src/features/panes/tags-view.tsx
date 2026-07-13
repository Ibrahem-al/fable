/**
 * Tags pane — OWNER: W5c panes (digest-core §5.6 / digest-ui §1.9).
 *
 * Vault-wide, hierarchical tag tree derived from metadataCache.getAllTags():
 * nested on '/', per-tag occurrence counts (rolled up to parents), collapse/
 * expand with persisted-per-session state, sort by frequency or name, and a
 * search-within-tags filter. Clicking a tag runs a `tag:` search.
 *
 * Search hand-off (MODULES §W5c): the query is seeded onto the search view's
 * state and the documented `global-search:open-with-query` command is dispatched;
 * if the search engine (W5a) hasn't registered it this wave, the search pane is
 * revealed as a fallback. (W5a: read `state.query` on the `search` view to
 * consume this — see .build/reports/w5c-panes.md.)
 */
import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { ArrowUpDown, ChevronsDownUp, Filter } from 'lucide-react';
import type { App, ViewDefinition, ViewProps } from '@/core/types';
import { useApp } from '@/ui/app-context';
import { allTagIds, buildTagTree, type TagSort, type TagTreeNode } from './derive';
import {
  Chevron,
  FilterInput,
  PaneHeaderButton,
  PaneMessage,
  PaneScaffold,
  PopMenu,
  useCacheTick,
  useCollapse,
  type CollapseState,
  type MenuOption,
} from './common';

const SORT_OPTIONS: MenuOption<TagSort>[] = [
  { value: 'frequency', label: 'Frequency (high to low)' },
  { value: 'name', label: 'Name (A to Z)' },
  { value: 'name-rev', label: 'Name (Z to A)' },
];

/** Run a `tag:` search for the given tag (with leading '#'). */
async function openTagSearch(app: App, tag: string): Promise<void> {
  const query = `tag:${tag}`;
  const searchLeaf = app.workspace.getLeavesOfType('search')[0];
  if (searchLeaf) app.workspace.setLeafState(searchLeaf.id, { query });
  const ran = await app.commands.execute('global-search:open-with-query');
  if (!ran) {
    app.workspace.revealSidebarView('search');
    console.info(`[fable] tag search pending search engine: ${query}`);
  }
}

/** Prune the tree to nodes whose id matches, keeping ancestors of matches. */
function filterTree(nodes: TagTreeNode[], query: string): TagTreeNode[] {
  const q = query.trim().toLowerCase();
  if (!q) return nodes;
  const walk = (list: TagTreeNode[]): TagTreeNode[] => {
    const out: TagTreeNode[] = [];
    for (const n of list) {
      const kids = walk(n.children);
      if (n.id.toLowerCase().includes(q) || kids.length) out.push({ ...n, children: kids });
    }
    return out;
  };
  return walk(nodes);
}

function TagRow({
  node,
  depth,
  collapse,
  forceOpen,
  app,
}: {
  node: TagTreeNode;
  depth: number;
  collapse: CollapseState;
  forceOpen: boolean;
  app: App;
}) {
  const hasChildren = node.children.length > 0;
  const open = forceOpen || !collapse.isCollapsed(node.id);
  const fullTag = '#' + node.id;
  return (
    <>
      <div className="fable-tag-row" style={{ paddingInlineStart: depth * 16 + 4 }} title={`${fullTag} · ${node.count}`}>
        {hasChildren ? (
          <span
            className="fable-tree-chevron is-interactive"
            onClick={(e) => {
              e.stopPropagation();
              collapse.toggle(node.id);
            }}
          >
            <Chevron open={open} />
          </span>
        ) : (
          <span className="fable-tree-spacer" />
        )}
        <span className="fable-tag-name" onClick={() => void openTagSearch(app, fullTag)}>
          <span className="fable-tag-hash">#</span>
          {depth === 0 ? node.id : node.name}
        </span>
        <span className="fable-tag-count">{node.count}</span>
      </div>
      {hasChildren && open
        ? node.children.map((child) => (
            <TagRow key={child.id} node={child} depth={depth + 1} collapse={collapse} forceOpen={forceOpen} app={app} />
          ))
        : null}
    </>
  );
}

function Section({ children }: { children: ReactNode }) {
  return <div className="fable-tag-tree">{children}</div>;
}

function TagsComponent(_props: ViewProps) {
  const app = useApp();
  const tick = useCacheTick(app);
  const [sort, setSort] = useState<TagSort>('frequency');
  const [filtering, setFiltering] = useState(false);
  const [query, setQuery] = useState('');
  const collapse = useCollapse();

  const tree = useMemo(() => buildTagTree(app.metadataCache.getAllTags(), sort), [app, sort, tick]);
  const shown = useMemo(() => filterTree(tree, query), [tree, query]);
  const forceOpen = query.trim() !== '';
  const total = useMemo(() => tree.reduce((n, t) => n + t.count, 0), [tree]);

  const actions = (
    <>
      <PaneHeaderButton title="Collapse all" onClick={() => collapse.collapseAll(allTagIds(tree))}>
        <ChevronsDownUp size={15} strokeWidth={1.75} />
      </PaneHeaderButton>
      <PopMenu
        title="Change sort order"
        icon={<ArrowUpDown size={15} strokeWidth={1.75} />}
        options={SORT_OPTIONS}
        value={sort}
        onSelect={setSort}
      />
      <PaneHeaderButton
        title="Show search filter"
        active={filtering}
        onClick={() => {
          setFiltering((v) => !v);
          setQuery('');
        }}
      >
        <Filter size={15} strokeWidth={1.75} />
      </PaneHeaderButton>
    </>
  );

  return (
    <PaneScaffold title="Tags" subtitle={`${total} tag${total === 1 ? '' : 's'}`} actions={actions}>
      {filtering ? <FilterInput value={query} onChange={setQuery} placeholder="Search tags…" /> : null}
      {shown.length === 0 ? (
        <PaneMessage>{tree.length === 0 ? 'No tags in this vault.' : 'No matching tags.'}</PaneMessage>
      ) : (
        <Section>
          {shown.map((node) => (
            <TagRow key={node.id} node={node} depth={0} collapse={collapse} forceOpen={forceOpen} app={app} />
          ))}
        </Section>
      )}
    </PaneScaffold>
  );
}

export const tagsViewDefinition: ViewDefinition = {
  type: 'tag',
  icon: 'tag',
  displayName: 'Tags',
  component: TagsComponent,
};
