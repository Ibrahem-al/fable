/**
 * Shared pane primitives — OWNER: W5c panes.
 * Hooks and small presentational components reused by the four navigation
 * panes. Subscriptions follow the scaffold's `on(...)=>unsubscribe` model and
 * clean up in effect teardown (StrictMode double-mount safe).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Check, ChevronDown, ChevronRight, CornerDownRight } from 'lucide-react';
import type { App, TFile, VaultPath } from '@/core/types';
import { Icon } from '@/ui/icon';
import type { Snippet } from './derive';

/* ============================================================================
 * Hooks
 * ========================================================================== */

/**
 * Last file the panes followed, cached at module scope so it survives a pane
 * REMOUNT (switching right-sidebar tabs unmounts/remounts the panes, and the
 * newly-active sidebar leaf has no file). Resets naturally on page reload.
 */
let lastActiveFilePath: VaultPath | null = null;

/**
 * The file the contextual panes should follow. Resilient to sidebar focus:
 * clicking a pane makes a fileless sidebar leaf "active" (getActiveFile()===null),
 * so we KEEP the last file while any file-bearing leaf remains open, and only
 * clear when every note/canvas tab is closed — matching Obsidian.
 */
export function useActiveFile(app: App): TFile | null {
  const [path, setPath] = useState<VaultPath | null>(() => {
    const p = pickActiveFile(app);
    if (p !== undefined) lastActiveFilePath = p;
    return lastActiveFilePath;
  });

  useEffect(() => {
    const update = (): void => {
      const p = pickActiveFile(app);
      if (p !== undefined) {
        lastActiveFilePath = p;
        setPath(p);
      }
    };
    const offs = [
      app.workspace.on('file-open', update),
      app.workspace.on('active-leaf-change', update),
      // A rename/delete of the tracked file should refresh identity.
      app.vault.on('rename', update),
      app.vault.on('delete', update),
    ];
    update();
    return () => {
      for (const off of offs) off();
    };
  }, [app]);

  return path ? app.vault.getFileByPath(path) : null;
}

/** null = a file is active; null-but-keep = undefined; null = nothing open. */
function pickActiveFile(app: App): VaultPath | null | undefined {
  const active = app.workspace.getActiveFile();
  if (active) return active;
  const hasFileLeaf =
    app.workspace.getLeavesOfType('markdown').length > 0 ||
    app.workspace.getLeavesOfType('canvas').length > 0;
  return hasFileLeaf ? undefined : null;
}

/**
 * A monotonic counter bumped (coalesced via rAF) whenever the metadata cache
 * mutates. Panes depend on it to recompute derived data reactively without
 * polling. Also bumps on vault 'modify' so context snippets track live edits.
 */
export function useCacheTick(app: App): number {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let raf = 0;
    const bump = (): void => {
      if (typeof requestAnimationFrame !== 'function') {
        setTick((t) => t + 1);
        return;
      }
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => setTick((t) => t + 1));
    };
    const offs = [
      app.metadataCache.on('resolved', bump),
      app.metadataCache.on('changed', bump),
      app.metadataCache.on('removed', bump),
      app.vault.on('modify', bump),
    ];
    return () => {
      if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(raf);
      for (const off of offs) off();
    };
  }, [app]);
  return tick;
}

/** Collapse/expand state for a set of keys, with collapse-all / expand-all. */
export interface CollapseState {
  isCollapsed: (key: string) => boolean;
  toggle: (key: string) => void;
  collapseAll: (keys: string[]) => void;
  expandAll: () => void;
}

export function useCollapse(): CollapseState {
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());
  const isCollapsed = useCallback((key: string) => collapsed.has(key), [collapsed]);
  const toggle = useCallback(
    (key: string) =>
      setCollapsed((prev) => {
        const next = new Set(prev);
        if (next.has(key)) next.delete(key);
        else next.add(key);
        return next;
      }),
    [],
  );
  const collapseAll = useCallback((keys: string[]) => setCollapsed(new Set(keys)), []);
  const expandAll = useCallback(() => setCollapsed(new Set()), []);
  return useMemo(
    () => ({ isCollapsed, toggle, collapseAll, expandAll }),
    [isCollapsed, toggle, collapseAll, expandAll],
  );
}

/* ============================================================================
 * Presentational
 * ========================================================================== */

export function PaneScaffold({
  title,
  subtitle,
  actions,
  children,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="fable-pane">
      <div className="fable-pane-header">
        <span className="fable-pane-title" title={subtitle}>
          {title}
        </span>
        {actions ? <div className="fable-pane-actions">{actions}</div> : null}
      </div>
      <div className="fable-pane-body">{children}</div>
    </div>
  );
}

export function PaneMessage({ children }: { children: ReactNode }) {
  return <div className="fable-pane-empty u-muted">{children}</div>;
}

export function PaneHeaderButton({
  title,
  active,
  onClick,
  children,
}: {
  title: string;
  active?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      className={`fable-icon-btn${active ? ' is-active' : ''}`}
      title={title}
      aria-pressed={active}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

/** "Search within results" input row (revealed by the filter toggle). */
export function FilterInput({
  value,
  onChange,
  placeholder = 'Search…',
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  const ref = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return (
    <div className="fable-pane-filter">
      <input
        ref={ref}
        type="search"
        className="fable-pane-filter-input"
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

/** A small self-contained dropdown (sort menus) — closes on outside click. */
export interface MenuOption<T extends string> {
  value: T;
  label: string;
}

export function PopMenu<T extends string>({
  title,
  icon,
  options,
  value,
  onSelect,
}: {
  title: string;
  icon: ReactNode;
  options: MenuOption<T>[];
  value: T;
  onSelect: (value: T) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent): void => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="fable-pop" ref={ref}>
      <button
        className={`fable-icon-btn${open ? ' is-active' : ''}`}
        title={title}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        {icon}
      </button>
      {open ? (
        <div className="fable-pop-menu" role="menu">
          {options.map((opt) => (
            <button
              key={opt.value}
              role="menuitemradio"
              aria-checked={opt.value === value}
              className="fable-pop-item"
              onClick={() => {
                onSelect(opt.value);
                setOpen(false);
              }}
            >
              <span className="fable-pop-check">
                {opt.value === value ? <Check size={13} strokeWidth={2} /> : null}
              </span>
              {opt.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** Chevron used on collapsible section/file headers. */
export function Chevron({ open }: { open: boolean }) {
  return (
    <span className="fable-tree-chevron">
      {open ? <ChevronDown size={14} strokeWidth={1.75} /> : <ChevronRight size={14} strokeWidth={1.75} />}
    </span>
  );
}

/** A context snippet with the matched span highlighted. */
export function SnippetView({ snippet, alias }: { snippet: Snippet; alias?: boolean }) {
  return (
    <span className="fable-snippet">
      {alias ? (
        <CornerDownRight size={12} strokeWidth={1.75} className="fable-alias-arrow" />
      ) : null}
      <span className="fable-snippet-text">
        {snippet.before}
        <span className="fable-snippet-match">{snippet.match}</span>
        {snippet.after}
      </span>
    </span>
  );
}

/* ============================================================================
 * Result groups (shared by Backlinks + Outgoing "Links")
 * ========================================================================== */

export interface ResultRow {
  key: string;
  snippet: Snippet | null;
  /** Fallback text when there is no line snippet (e.g. a frontmatter link). */
  fallback?: string;
  alias?: boolean;
  /** Surrounding lines, shown when "Show more context" is on. */
  context?: { above: string[]; below: string[] };
  onClick: () => void;
  /** Optional inline action (the unlinked-mention "Link" button). */
  action?: { label: string; title?: string; onClick: () => void | Promise<void> };
}

export interface ResultGroup {
  /** Unique React + collapse key (namespaced so one file can appear twice). */
  id: string;
  /** Real vault path, shown as the row tooltip. */
  path: VaultPath;
  title: string;
  /** Muted note count / path hint. */
  meta?: string;
  onOpen: () => void;
  rows: ResultRow[];
  /** Rendered muted (unresolved link group). */
  muted?: boolean;
  icon?: string;
}

export function ResultGroupList({
  groups,
  collapse,
}: {
  groups: ResultGroup[];
  collapse: CollapseState;
}) {
  return (
    <div className="fable-result-groups">
      {groups.map((group) => {
        const open = !collapse.isCollapsed(group.id);
        return (
          <div key={group.id} className={`fable-result-group${group.muted ? ' is-muted' : ''}`}>
            <div className="fable-result-file" onClick={() => collapse.toggle(group.id)}>
              <Chevron open={open} />
              <Icon name={group.icon ?? 'file-text'} size={14} className="fable-result-file-icon" />
              <span
                className="fable-result-file-title"
                title={group.path}
                onClick={(e) => {
                  e.stopPropagation();
                  group.onOpen();
                }}
              >
                {group.title}
              </span>
              {group.meta ? <span className="fable-result-file-meta">{group.meta}</span> : null}
              <span className="fable-result-file-count">{group.rows.length}</span>
            </div>
            {open ? (
              <div className="fable-result-rows">
                {group.rows.map((row) => (
                  <div key={row.key} className="fable-result-row">
                    <button className="fable-result-hit" onClick={row.onClick}>
                      {row.context?.above.map((l, i) => (
                        <span key={`a${i}`} className="fable-context-line u-faint">
                          {l}
                        </span>
                      ))}
                      {row.snippet ? (
                        <SnippetView snippet={row.snippet} alias={row.alias} />
                      ) : (
                        <span className="fable-snippet">
                          <span className="fable-snippet-text u-muted">{row.fallback ?? ''}</span>
                        </span>
                      )}
                      {row.context?.below.map((l, i) => (
                        <span key={`b${i}`} className="fable-context-line u-faint">
                          {l}
                        </span>
                      ))}
                    </button>
                    {row.action ? (
                      <button
                        className="fable-link-action"
                        title={row.action.title ?? row.action.label}
                        onClick={(e) => {
                          e.stopPropagation();
                          void row.action?.onClick();
                        }}
                      >
                        {row.action.label}
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

/* ============================================================================
 * Grouped-hit model (shared by Backlinks linked/unlinked + Outgoing "Links")
 * ========================================================================== */

export interface GroupHit {
  key: string;
  snippet: Snippet | null;
  /** Text shown when there is no line snippet (frontmatter/synthetic links). */
  fallback?: string;
  above: string[];
  below: string[];
  alias?: boolean;
  onClick: () => void;
  action?: { label: string; title?: string; onClick: () => void | Promise<void> };
}

export interface SourceGroup {
  /** Unique key (namespaced so a file can appear in two sections). */
  id: string;
  path: VaultPath;
  title: string;
  mtime: number;
  meta?: string;
  muted?: boolean;
  icon?: string;
  onOpen: () => void;
  hits: GroupHit[];
}

export type GroupSort = 'name-asc' | 'name-desc' | 'mtime-desc' | 'mtime-asc';

export const GROUP_SORT_OPTIONS: MenuOption<GroupSort>[] = [
  { value: 'name-asc', label: 'File name (A to Z)' },
  { value: 'name-desc', label: 'File name (Z to A)' },
  { value: 'mtime-desc', label: 'Modified time (new to old)' },
  { value: 'mtime-asc', label: 'Modified time (old to new)' },
];

export function sortSourceGroups(groups: SourceGroup[], sort: GroupSort): SourceGroup[] {
  const out = [...groups];
  out.sort((a, b) => {
    switch (sort) {
      case 'name-asc':
        return a.title.localeCompare(b.title);
      case 'name-desc':
        return b.title.localeCompare(a.title);
      case 'mtime-desc':
        return b.mtime - a.mtime || a.title.localeCompare(b.title);
      case 'mtime-asc':
        return a.mtime - b.mtime || a.title.localeCompare(b.title);
    }
  });
  return out;
}

/** Filter (by file title / snippet text) + apply "more context"; count hits. */
export function groupsToResult(
  groups: SourceGroup[],
  opts: { filter: string; moreContext: boolean },
): { groups: ResultGroup[]; hitCount: number } {
  let hitCount = 0;
  const result: ResultGroup[] = [];
  for (const g of groups) {
    const hits = g.hits.filter((h) => {
      if (matchesFilter(g.title, opts.filter)) return true;
      const s = h.snippet;
      const hay = s ? `${s.before}${s.match}${s.after}` : (h.fallback ?? '');
      return matchesFilter(hay, opts.filter);
    });
    if (hits.length === 0) continue;
    hitCount += hits.length;
    const rows: ResultRow[] = hits.map((h) => {
      const row: ResultRow = { key: h.key, snippet: h.snippet, onClick: h.onClick };
      if (h.fallback !== undefined) row.fallback = h.fallback;
      if (h.alias) row.alias = true;
      if (opts.moreContext && (h.above.length || h.below.length)) {
        row.context = { above: h.above, below: h.below };
      }
      if (h.action) row.action = h.action;
      return row;
    });
    const group: ResultGroup = {
      id: g.id,
      path: g.path,
      title: g.title,
      onOpen: g.onOpen,
      rows,
    };
    if (g.meta !== undefined) group.meta = g.meta;
    if (g.muted) group.muted = true;
    if (g.icon !== undefined) group.icon = g.icon;
    result.push(group);
  }
  return { groups: result, hitCount };
}

/* ============================================================================
 * Helpers
 * ========================================================================== */

/** Case-insensitive substring filter used by "search within results". */
export function matchesFilter(haystack: string, query: string): boolean {
  const q = query.trim().toLowerCase();
  return q === '' || haystack.toLowerCase().includes(q);
}

/** Split a linktext into its path part (before '#') — no core-internal import. */
export function linkPathPart(link: string): string {
  const hash = link.indexOf('#');
  return hash === -1 ? link : link.slice(0, hash);
}
