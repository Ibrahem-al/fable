/**
 * Outgoing links pane — OWNER: W5c panes (digest-core §3.8).
 *
 * Inverse of Backlinks: references FROM the active note.
 *  - Links (resolved)   : internal links/embeds/frontmatter-links that resolve
 *                         to a vault file, grouped by target with a context
 *                         snippet from the active note; click → open the target
 *                         (via workspace.openLinkText, so #headings/^blocks jump).
 *  - Unresolved links   : ghost targets that don't exist yet, rendered muted;
 *                         click → create + open (workspace.openLinkText).
 * Links inside code blocks are already excluded upstream by the OFM scanner.
 */
import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { AlignLeft, ArrowUpDown, ChevronsDownUp, Filter } from 'lucide-react';
import type { App, TFile, ViewDefinition, ViewProps } from '@/core/types';
import { useApp } from '@/ui/app-context';
import { neighborLines, snippetForPos, type Snippet } from './derive';
import {
  Chevron,
  FilterInput,
  GROUP_SORT_OPTIONS,
  PaneHeaderButton,
  PaneMessage,
  PaneScaffold,
  PopMenu,
  ResultGroupList,
  groupsToResult,
  linkPathPart,
  matchesFilter,
  sortSourceGroups,
  useActiveFile,
  useCacheTick,
  useCollapse,
  type GroupHit,
  type GroupSort,
  type SourceGroup,
} from './common';

interface OutRef {
  link: string;
  original: string;
  hasDisplay: boolean;
  /** Absolute offsets in the source; null for frontmatter links. */
  pos: { start: number; end: number; line: number } | null;
}

interface UnresolvedRow {
  key: string;
  text: string;
  count: number;
  onClick: () => void;
}

/* -- derivation ------------------------------------------------------------- */

function collectRefs(app: App, file: TFile): OutRef[] {
  const meta = app.metadataCache.getFileCache(file);
  if (!meta) return [];
  const refs: OutRef[] = [];
  for (const l of [...(meta.links ?? []), ...(meta.embeds ?? [])]) {
    refs.push({
      link: l.link,
      original: l.original,
      hasDisplay: !!l.displayText,
      pos: { start: l.position.start.offset, end: l.position.end.offset, line: l.position.start.line },
    });
  }
  for (const f of meta.frontmatterLinks ?? []) {
    refs.push({ link: f.link, original: f.original, hasDisplay: !!f.displayText, pos: null });
  }
  return refs;
}

async function computeOutgoing(
  app: App,
  file: TFile,
): Promise<{ resolved: SourceGroup[]; unresolved: UnresolvedRow[] }> {
  const refs = collectRefs(app, file);
  let text = '';
  try {
    text = await app.vault.cachedRead(file);
  } catch {
    /* fall back to fallbacks */
  }

  const groupMap = new Map<string, SourceGroup>();
  const unresolvedMap = new Map<string, UnresolvedRow>();

  refs.forEach((ref, i) => {
    const pathPart = linkPathPart(ref.link);
    const dest = app.metadataCache.getFirstLinkpathDest(pathPart, file.path);
    if (dest) {
      const key = `R:${dest.path}`;
      let group = groupMap.get(key);
      if (!group) {
        group = {
          id: key,
          path: dest.path,
          title: dest.basename,
          mtime: dest.stat.mtime,
          icon: dest.extension === 'md' ? 'file-text' : 'file',
          onOpen: () => app.workspace.openFile(dest.path, { active: true }),
          hits: [],
        };
        groupMap.set(key, group);
      }
      let snippet: Snippet | null = null;
      let above: string[] = [];
      let below: string[] = [];
      if (ref.pos) {
        snippet = snippetForPos(text, { start: locOf(ref.pos.start, ref.pos.line), end: locOf(ref.pos.end, ref.pos.line) });
        const ctx = neighborLines(text, ref.pos.line);
        above = ctx.above;
        below = ctx.below;
      }
      const hit: GroupHit = {
        key: `${key}:${i}`,
        snippet,
        above,
        below,
        alias: ref.hasDisplay,
        onClick: () => void app.workspace.openLinkText(ref.link, file.path, { active: true }),
      };
      if (!snippet) hit.fallback = ref.original;
      group.hits.push(hit);
    } else {
      const target = (pathPart || ref.link).trim();
      if (!target) return;
      const key = target.toLowerCase();
      const existing = unresolvedMap.get(key);
      if (existing) existing.count += 1;
      else
        unresolvedMap.set(key, {
          key,
          text: target,
          count: 1,
          onClick: () => void app.workspace.openLinkText(ref.link, file.path, { active: true }),
        });
    }
  });

  return { resolved: [...groupMap.values()], unresolved: [...unresolvedMap.values()] };
}

/** Rebuild a Pos-like from an offset (only offset is used downstream). */
function locOf(offset: number, line: number): { line: number; col: number; offset: number } {
  return { line, col: 0, offset };
}

/* -- component -------------------------------------------------------------- */

function Section({
  title,
  count,
  open,
  onToggle,
  children,
}: {
  title: string;
  count: number;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <div className="fable-pane-section">
      <div className="fable-section-header" onClick={onToggle}>
        <Chevron open={open} />
        <span className="fable-section-title">{title}</span>
        <span className="fable-section-count">{count}</span>
      </div>
      {open ? children : null}
    </div>
  );
}

function UnresolvedList({ rows, filter }: { rows: UnresolvedRow[]; filter: string }) {
  const shown = rows.filter((r) => matchesFilter(r.text, filter));
  if (shown.length === 0) return <PaneMessage>No unresolved links.</PaneMessage>;
  return (
    <div className="fable-result-groups">
      {shown.map((r) => (
        <button key={r.key} className="fable-unresolved-row" title={`Create "${r.text}"`} onClick={r.onClick}>
          <span className="fable-unresolved-text">{r.text}</span>
          {r.count > 1 ? <span className="fable-result-file-count">{r.count}</span> : null}
        </button>
      ))}
    </div>
  );
}

function OutgoingComponent(_props: ViewProps) {
  const app = useApp();
  const file = useActiveFile(app);
  const tick = useCacheTick(app);

  const [resolved, setResolved] = useState<SourceGroup[]>([]);
  const [unresolved, setUnresolved] = useState<UnresolvedRow[]>([]);
  const [linksOpen, setLinksOpen] = useState(true);
  const [ghostsOpen, setGhostsOpen] = useState(true);

  const [sort, setSort] = useState<GroupSort>('name-asc');
  const [moreContext, setMoreContext] = useState(false);
  const [filtering, setFiltering] = useState(false);
  const [query, setQuery] = useState('');
  const collapse = useCollapse();

  useEffect(() => {
    if (!file) {
      setResolved([]);
      setUnresolved([]);
      return;
    }
    let cancelled = false;
    void computeOutgoing(app, file).then((r) => {
      if (cancelled) return;
      setResolved(r.resolved);
      setUnresolved(r.unresolved);
    });
    return () => {
      cancelled = true;
    };
  }, [app, file, tick]);

  const linksView = useMemo(
    () => groupsToResult(sortSourceGroups(resolved, sort), { filter: query, moreContext }),
    [resolved, sort, query, moreContext],
  );

  const actions = (
    <>
      <PaneHeaderButton title="Collapse results" onClick={() => collapse.collapseAll(linksView.groups.map((g) => g.id))}>
        <ChevronsDownUp size={15} strokeWidth={1.75} />
      </PaneHeaderButton>
      <PaneHeaderButton title="Show more context" active={moreContext} onClick={() => setMoreContext((v) => !v)}>
        <AlignLeft size={15} strokeWidth={1.75} />
      </PaneHeaderButton>
      <PopMenu
        title="Change sort order"
        icon={<ArrowUpDown size={15} strokeWidth={1.75} />}
        options={GROUP_SORT_OPTIONS}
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
    <PaneScaffold title="Outgoing links" subtitle={file ? `Links from ${file.basename}` : 'Outgoing links'} actions={actions}>
      {filtering ? <FilterInput value={query} onChange={setQuery} placeholder="Search links…" /> : null}
      {!file ? (
        <PaneMessage>No active note.</PaneMessage>
      ) : (
        <>
          <Section title="Links" count={linksView.hitCount} open={linksOpen} onToggle={() => setLinksOpen((v) => !v)}>
            {linksView.groups.length === 0 ? (
              <PaneMessage>No links.</PaneMessage>
            ) : (
              <ResultGroupList groups={linksView.groups} collapse={collapse} />
            )}
          </Section>

          <Section title="Unresolved links" count={unresolved.length} open={ghostsOpen} onToggle={() => setGhostsOpen((v) => !v)}>
            <UnresolvedList rows={unresolved} filter={query} />
          </Section>
        </>
      )}
    </PaneScaffold>
  );
}

export const outgoingViewDefinition: ViewDefinition = {
  type: 'outgoing-link',
  icon: 'arrow-right',
  displayName: 'Outgoing links',
  component: OutgoingComponent,
};
