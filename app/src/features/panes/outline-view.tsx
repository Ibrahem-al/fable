/**
 * Outline pane — OWNER: W5c panes (digest-ui §1.9).
 *
 * Heading tree of the active note (metadataCache headings), nested by level,
 * collapsible, with a search-within-headings filter. Clicking a heading scrolls
 * the note's editor to that heading via the workspace eState mechanism (W3b/W4):
 * we target the open markdown leaf and patch its eState (preserving the note's
 * current view/mode) so the editor scrolls without a disruptive re-open.
 *
 * Auto-highlighting the heading of the current scroll position is deferred to
 * W6 — the frozen editor interfaces expose no scroll-position signal to read.
 */
import { useMemo, useState } from 'react';
import { ChevronsDownUp, Filter } from 'lucide-react';
import type { App, ViewDefinition, ViewProps } from '@/core/types';
import { useApp } from '@/ui/app-context';
import { buildOutline, type OutlineNode } from './derive';
import {
  Chevron,
  FilterInput,
  PaneHeaderButton,
  PaneMessage,
  PaneScaffold,
  useActiveFile,
  useCacheTick,
  useCollapse,
  type CollapseState,
} from './common';

/** Scroll the note's editor to a heading line, preserving its view/mode. */
function scrollToLine(app: App, path: string, line: number): void {
  const leaf = app.workspace.getLeavesOfType('markdown').find((l) => l.state.state['file'] === path);
  if (leaf) {
    app.workspace.setActiveLeaf(leaf.id);
    app.workspace.setLeafState(leaf.id, { eState: { line } });
  } else {
    app.workspace.openFile(path, { active: true, eState: { line } });
  }
}

/** Collect every collapsible heading id (has children) for collapse-all. */
function collapsibleIds(nodes: OutlineNode[]): string[] {
  const out: string[] = [];
  const walk = (list: OutlineNode[]): void => {
    for (const n of list) {
      if (n.children.length) {
        out.push(keyOf(n));
        walk(n.children);
      }
    }
  };
  walk(nodes);
  return out;
}

function keyOf(node: OutlineNode): string {
  return `${node.line}:${node.heading}`;
}

/** Prune to headings matching the filter, keeping ancestors of matches. */
function filterOutline(nodes: OutlineNode[], query: string): OutlineNode[] {
  const q = query.trim().toLowerCase();
  if (!q) return nodes;
  const walk = (list: OutlineNode[]): OutlineNode[] => {
    const out: OutlineNode[] = [];
    for (const n of list) {
      const kids = walk(n.children);
      if (n.heading.toLowerCase().includes(q) || kids.length) out.push({ ...n, children: kids });
    }
    return out;
  };
  return walk(nodes);
}

function OutlineRow({
  node,
  depth,
  collapse,
  forceOpen,
  onPick,
}: {
  node: OutlineNode;
  depth: number;
  collapse: CollapseState;
  forceOpen: boolean;
  onPick: (line: number) => void;
}) {
  const key = keyOf(node);
  const hasChildren = node.children.length > 0;
  const open = forceOpen || !collapse.isCollapsed(key);
  return (
    <>
      <div
        className={`fable-outline-row is-h${node.level}`}
        style={{ paddingInlineStart: depth * 16 + 4 }}
        title={node.heading}
      >
        {hasChildren ? (
          <span
            className="fable-tree-chevron is-interactive"
            onClick={(e) => {
              e.stopPropagation();
              collapse.toggle(key);
            }}
          >
            <Chevron open={open} />
          </span>
        ) : (
          <span className="fable-tree-spacer" />
        )}
        <span className="fable-outline-title" onClick={() => onPick(node.line)}>
          {node.heading || '(untitled heading)'}
        </span>
      </div>
      {hasChildren && open
        ? node.children.map((child) => (
            <OutlineRow key={keyOf(child)} node={child} depth={depth + 1} collapse={collapse} forceOpen={forceOpen} onPick={onPick} />
          ))
        : null}
    </>
  );
}

function OutlineComponent(_props: ViewProps) {
  const app = useApp();
  const file = useActiveFile(app);
  const tick = useCacheTick(app);
  const [filtering, setFiltering] = useState(false);
  const [query, setQuery] = useState('');
  const collapse = useCollapse();

  const tree = useMemo(() => {
    if (!file) return [];
    const headings = app.metadataCache.getFileCache(file)?.headings ?? [];
    return buildOutline(headings);
  }, [app, file, tick]);

  const shown = useMemo(() => filterOutline(tree, query), [tree, query]);
  const forceOpen = query.trim() !== '';

  const pick = (line: number): void => {
    if (file) scrollToLine(app, file.path, line);
  };

  const actions = (
    <>
      <PaneHeaderButton title="Collapse all" onClick={() => collapse.collapseAll(collapsibleIds(tree))}>
        <ChevronsDownUp size={15} strokeWidth={1.75} />
      </PaneHeaderButton>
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
    <PaneScaffold title="Outline" subtitle={file ? `Outline of ${file.basename}` : 'Outline'} actions={actions}>
      {filtering ? <FilterInput value={query} onChange={setQuery} placeholder="Search headings…" /> : null}
      {!file ? (
        <PaneMessage>No active note.</PaneMessage>
      ) : shown.length === 0 ? (
        <PaneMessage>{tree.length === 0 ? 'No headings in this note.' : 'No matching headings.'}</PaneMessage>
      ) : (
        <div className="fable-outline-tree">
          {shown.map((node) => (
            <OutlineRow key={keyOf(node)} node={node} depth={0} collapse={collapse} forceOpen={forceOpen} onPick={pick} />
          ))}
        </div>
      )}
    </PaneScaffold>
  );
}

export const outlineViewDefinition: ViewDefinition = {
  type: 'outline',
  icon: 'list',
  displayName: 'Outline',
  component: OutlineComponent,
};
