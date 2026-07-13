/**
 * Backlinks pane — OWNER: W5c panes (digest-core §3.8 / §9).
 *
 * Follows the active note and shows incoming references in two sections:
 *  - Linked mentions   : real [[wikilink]]/embed occurrences (metadataCache
 *                        .getBacklinksForFile), grouped by source file with a
 *                        context snippet per hit; click → open source at the hit.
 *  - Unlinked mentions : the note's name/alias as raw text (cache
 *                        .getUnlinkedMentions, excluded files omitted), each with
 *                        a "Link" action that wraps the occurrence in [[...]]
 *                        (aliased form for alias/case differences) via vault.process.
 * Controls: collapse-all, show-more-context, search-within-results filter,
 * and a sort menu. All live-update on cache/vault events (StrictMode-safe).
 */
import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { AlignLeft, ArrowUpDown, ChevronsDownUp, Filter } from 'lucide-react';
import type { App, LinkCache, Pos, TFile, ViewDefinition, ViewProps } from '@/core/types';
import { useApp } from '@/ui/app-context';
import { makeMentionLink, neighborLines, snippetForPos, wrapMention, type Snippet } from './derive';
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
  sortSourceGroups,
  useActiveFile,
  useCacheTick,
  useCollapse,
  type GroupHit,
  type GroupSort,
  type SourceGroup,
} from './common';

/* -- data derivation -------------------------------------------------------- */

/** Build a snippet for a link occurrence; synthetic (frontmatter) links have no line. */
function snippetForRef(text: string, ref: LinkCache): Snippet | null {
  const zero = ref.position.start.offset === 0 && ref.position.end.offset === 0;
  if (zero) return null; // frontmatter/synthetic link — no source line
  return snippetForPos(text, ref.position);
}

async function computeLinked(app: App, file: TFile): Promise<SourceGroup[]> {
  const map = app.metadataCache.getBacklinksForFile(file);
  const groups: SourceGroup[] = [];
  for (const [srcPath, refs] of map) {
    const src = app.vault.getFileByPath(srcPath);
    if (!src) continue;
    let text = '';
    try {
      text = await app.vault.cachedRead(src);
    } catch {
      /* render with fallbacks */
    }
    const hits: GroupHit[] = refs.map((ref, i) => {
      const snippet = snippetForRef(text, ref);
      const line = snippet?.line ?? 0;
      const ctx = neighborLines(text, line);
      const hit: GroupHit = {
        key: `${srcPath}:${i}:${ref.position.start.offset}`,
        snippet,
        above: ctx.above,
        below: ctx.below,
        alias: !!ref.displayText,
        onClick: () => app.workspace.openFile(srcPath, { active: true, eState: { match: ref.position } }),
      };
      if (!snippet) hit.fallback = ref.original;
      return hit;
    });
    groups.push({
      id: `L:${srcPath}`,
      path: srcPath,
      title: src.basename,
      mtime: src.stat.mtime,
      onOpen: () => app.workspace.openFile(srcPath, { active: true }),
      hits,
    });
  }
  return groups;
}

async function computeUnlinked(app: App, file: TFile): Promise<SourceGroup[]> {
  const map = await app.metadataCache.getUnlinkedMentions(file);
  const groups: SourceGroup[] = [];
  for (const [srcPath, positions] of map) {
    const src = app.vault.getFileByPath(srcPath);
    if (!src) continue;
    let text = '';
    try {
      text = await app.vault.cachedRead(src);
    } catch {
      continue;
    }
    const hits: GroupHit[] = positions.map((pos, i) => {
      const snippet = snippetForPos(text, pos);
      const ctx = neighborLines(text, snippet.line);
      const raw = snippet.match;
      return {
        key: `${srcPath}:${i}:${pos.start.offset}`,
        snippet,
        above: ctx.above,
        below: ctx.below,
        alias: raw.toLowerCase() !== file.basename.toLowerCase(),
        onClick: () => app.workspace.openFile(srcPath, { active: true, eState: { match: pos } }),
        action: { label: 'Link', title: 'Link this mention', onClick: () => linkMention(app, file, srcPath, pos, raw) },
      };
    });
    groups.push({
      id: `U:${srcPath}`,
      path: srcPath,
      title: src.basename,
      mtime: src.stat.mtime,
      onOpen: () => app.workspace.openFile(srcPath, { active: true }),
      hits,
    });
  }
  return groups;
}

/** Wrap one raw occurrence in a wikilink through the vault API (atomic edit). */
async function linkMention(app: App, target: TFile, srcPath: string, pos: Pos, rawMatch: string): Promise<void> {
  const src = app.vault.getFileByPath(srcPath);
  if (!src) return;
  const linktext = app.metadataCache.fileToLinktext(target, srcPath);
  const replacement = makeMentionLink(linktext, rawMatch);
  try {
    await app.vault.process(src, (data) => wrapMention(data, pos.start.offset, pos.end.offset, rawMatch, replacement) ?? data);
  } catch (err) {
    console.error('[fable] link mention failed', err);
  }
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

function BacklinksComponent(_props: ViewProps) {
  const app = useApp();
  const file = useActiveFile(app);
  const tick = useCacheTick(app);

  const [linked, setLinked] = useState<SourceGroup[]>([]);
  const [unlinked, setUnlinked] = useState<SourceGroup[]>([]);
  const [showUnlinked, setShowUnlinked] = useState(false);
  const [linkedOpen, setLinkedOpen] = useState(true);

  const [sort, setSort] = useState<GroupSort>('name-asc');
  const [moreContext, setMoreContext] = useState(false);
  const [filtering, setFiltering] = useState(false);
  const [query, setQuery] = useState('');
  const collapse = useCollapse();

  useEffect(() => {
    if (!file) {
      setLinked([]);
      return;
    }
    let cancelled = false;
    void computeLinked(app, file).then((g) => {
      if (!cancelled) setLinked(g);
    });
    return () => {
      cancelled = true;
    };
  }, [app, file, tick]);

  // Unlinked mentions are scanned lazily — only while the section is expanded.
  // The INITIAL scan (on expand / active-file change) is keyed ONLY on
  // [file, showUnlinked] and must NOT be torn down by unrelated metadata ticks:
  // on desktop the native file watcher echoes the app's own writes as a burst of
  // cache events, and because the vault read is genuinely async there, a
  // tick-keyed effect would cancel the in-flight O(vault) scan before it commits
  // — leaving the section permanently empty (W9 P1-1). Live refresh on churn is
  // handled by the separate DEBOUNCED effect below.
  useEffect(() => {
    if (!file || !showUnlinked) {
      setUnlinked([]);
      return;
    }
    let cancelled = false;
    void computeUnlinked(app, file).then((g) => {
      if (!cancelled) setUnlinked(g);
    });
    return () => {
      cancelled = true;
    };
  }, [app, file, showUnlinked]);

  // Live refresh on metadata/vault churn, DEBOUNCED so a burst of events (e.g.
  // the desktop watcher echoing writes) coalesces into a single trailing
  // recompute instead of restarting — and starving — the scan. The last good
  // result stays on screen while a burst is in flight.
  useEffect(() => {
    if (!file || !showUnlinked) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      void computeUnlinked(app, file).then((g) => {
        if (!cancelled) setUnlinked(g);
      });
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [app, file, tick, showUnlinked]);

  const linkedView = useMemo(
    () => groupsToResult(sortSourceGroups(linked, sort), { filter: query, moreContext }),
    [linked, sort, query, moreContext],
  );
  const unlinkedView = useMemo(
    () => groupsToResult(sortSourceGroups(unlinked, sort), { filter: query, moreContext }),
    [unlinked, sort, query, moreContext],
  );

  const collapseAllKeys = useMemo(
    () => [...linkedView.groups, ...unlinkedView.groups].map((g) => g.id),
    [linkedView, unlinkedView],
  );

  const actions = (
    <>
      <PaneHeaderButton title="Collapse results" onClick={() => collapse.collapseAll(collapseAllKeys)}>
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
    <PaneScaffold title="Backlinks" subtitle={file ? `Backlinks for ${file.basename}` : 'Backlinks'} actions={actions}>
      {filtering ? <FilterInput value={query} onChange={setQuery} placeholder="Search backlinks…" /> : null}
      {!file ? (
        <PaneMessage>No active note.</PaneMessage>
      ) : (
        <>
          <Section title="Linked mentions" count={linkedView.hitCount} open={linkedOpen} onToggle={() => setLinkedOpen((v) => !v)}>
            {linkedView.groups.length === 0 ? (
              <PaneMessage>No linked mentions.</PaneMessage>
            ) : (
              <ResultGroupList groups={linkedView.groups} collapse={collapse} />
            )}
          </Section>

          <Section title="Unlinked mentions" count={unlinkedView.hitCount} open={showUnlinked} onToggle={() => setShowUnlinked((v) => !v)}>
            {unlinkedView.groups.length === 0 ? (
              <PaneMessage>{showUnlinked ? 'No unlinked mentions.' : ''}</PaneMessage>
            ) : (
              <ResultGroupList groups={unlinkedView.groups} collapse={collapse} />
            )}
          </Section>
        </>
      )}
    </PaneScaffold>
  );
}

export const backlinksViewDefinition: ViewDefinition = {
  type: 'backlink',
  icon: 'link',
  displayName: 'Backlinks',
  component: BacklinksComponent,
};
