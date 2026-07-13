/**
 * Global search view — OWNER: W5a search (digest-ui §4.4).
 *
 * The left-sidebar search pane: a query input with session history, a Match-case
 * toggle, an options menu (sort order, collapse, more context, explain, copy),
 * and grouped-by-file results with highlighted snippets and click-to-open-at-match.
 * All durable state lives in `useSearchStore` so switching sidebar tabs doesn't
 * lose the query/results; this component only drives execution + rendering.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ArrowUpDown, ChevronsDownUp, Ellipsis } from 'lucide-react';
import type { App, TFile, ViewDefinition, ViewProps } from '@/core/types';
import { parentPath } from '@/core/paths';
import { useApp } from '@/ui/app-context';
import { Icon } from '@/ui/icon';
import { parseQuery, type SearchFileResult, type SearchSortOrder } from './query';
import { runSearch, explainQuery } from './query';
import { SEARCH_SORT_LABELS, useSearchStore } from './search-store';

const DEBOUNCE_MS = 150;

function SearchView({ state, setState }: ViewProps) {
  const app = useApp();
  const query = useSearchStore((s) => s.query);
  const matchCase = useSearchStore((s) => s.matchCase);
  const sort = useSearchStore((s) => s.sort);
  const collapsed = useSearchStore((s) => s.collapsed);
  const moreContext = useSearchStore((s) => s.moreContext);
  const explain = useSearchStore((s) => s.explain);
  const results = useSearchStore((s) => s.results);
  const running = useSearchStore((s) => s.running);
  const history = useSearchStore((s) => s.history);
  const focusNonce = useSearchStore((s) => s.focusNonce);

  const inputRef = useRef<HTMLInputElement>(null);
  const runIdRef = useRef(0);
  const [debounced, setDebounced] = useState(query);
  const [cacheNonce, setCacheNonce] = useState(0);
  const [openMenu, setOpenMenu] = useState<'sort' | 'more' | null>(null);
  const [collapsedFiles, setCollapsedFiles] = useState<ReadonlySet<string>>(new Set());
  const [historyIdx, setHistoryIdx] = useState(-1);

  /* debounce the query text before searching */
  useEffect(() => {
    const t = setTimeout(() => setDebounced(query), DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [query]);

  /*
   * W5c hand-off: siblings seed `state.query` onto this leaf via setLeafState
   * (e.g. the Tags pane's tag click) and dispatch global-search:open-with-query,
   * which normally consumes it first (see index.ts). This effect is the
   * fallback consumer for the command-less path (setLeafState + reveal only)
   * and for a query persisted un-consumed. Consume-then-clear like the editor's
   * eState; runs immediately (debounce bypassed) and focuses the input.
   */
  const incomingQuery = typeof state['query'] === 'string' ? (state['query'] as string) : '';
  useEffect(() => {
    if (incomingQuery.trim() === '') return;
    setState({ query: undefined });
    const s = useSearchStore.getState();
    s.setQuery(incomingQuery);
    s.pushHistory(incomingQuery);
    setDebounced(incomingQuery); // skip the keystroke debounce — run now
    setHistoryIdx(-1);
    s.requestFocus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incomingQuery]);

  /* live re-run when the vault/cache changes (debounced) */
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const bump = (): void => {
      clearTimeout(t);
      t = setTimeout(() => setCacheNonce((n) => n + 1), 200);
    };
    const offResolved = app.metadataCache.on('resolved', bump);
    const offRename = app.vault.on('rename', bump);
    const offDelete = app.vault.on('delete', bump);
    return () => {
      clearTimeout(t);
      offResolved();
      offRename();
      offDelete();
    };
  }, [app]);

  /* execute the search (cancellable; stale runs discarded) */
  useEffect(() => {
    const store = useSearchStore.getState();
    if (debounced.trim() === '') {
      store.setResults([]);
      store.setRunning(false);
      return;
    }
    const node = parseQuery(debounced);
    const runId = ++runIdRef.current;
    const controller = new AbortController();
    store.setRunning(true);
    void runSearch(app, node, {
      matchCase,
      sort,
      contextLines: moreContext ? 1 : 0,
      signal: controller.signal,
    })
      .then((res) => {
        if (runId !== runIdRef.current) return;
        useSearchStore.getState().setResults(res);
        useSearchStore.getState().setRunning(false);
      })
      .catch(() => {
        if (runId === runIdRef.current) useSearchStore.getState().setRunning(false);
      });
    return () => controller.abort();
  }, [app, debounced, matchCase, sort, moreContext, cacheNonce]);

  /* focus on mount + when a command requests it */
  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [focusNonce]);

  const store = useSearchStore.getState;

  const onInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === 'ArrowUp' && history.length > 0) {
      e.preventDefault();
      const idx = Math.min(historyIdx + 1, history.length - 1);
      setHistoryIdx(idx);
      store().setQuery(history[idx] ?? '');
    } else if (e.key === 'ArrowDown' && historyIdx >= 0) {
      e.preventDefault();
      const idx = historyIdx - 1;
      setHistoryIdx(idx);
      store().setQuery(idx < 0 ? '' : (history[idx] ?? ''));
    } else if (e.key === 'Enter') {
      store().pushHistory(query);
      setHistoryIdx(-1);
    } else if (e.key === 'Escape' && query !== '') {
      e.preventDefault();
      store().setQuery('');
      setHistoryIdx(-1);
    }
  };

  const copyResults = (): void => {
    const md = results
      .map((r) => {
        const file = app.vault.getFileByPath(r.path);
        const linktext = file ? app.metadataCache.fileToLinktext(file, '', true) : r.path;
        return `- [[${linktext}]]`;
      })
      .join('\n');
    void navigator.clipboard?.writeText(md);
    setOpenMenu(null);
  };

  const toggleFile = (path: string): void =>
    setCollapsedFiles((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });

  const fileCount = results.length;
  const explainText = useMemo(
    () => (explain && query.trim() !== '' ? explainQuery(parseQuery(query)) : ''),
    [explain, query],
  );

  return (
    <div className="fable-search-view">
      <div className="fable-search-bar">
        <div className="fable-search-input-wrap">
          <Icon name="search" size={15} className="fable-search-input-icon" />
          <input
            ref={inputRef}
            className="fable-search-input"
            type="text"
            placeholder="Search…"
            spellCheck={false}
            value={query}
            onChange={(e) => {
              store().setQuery(e.target.value);
              setHistoryIdx(-1);
            }}
            onKeyDown={onInputKeyDown}
          />
          {query !== '' && (
            <button
              className="fable-search-clear"
              title="Clear search"
              onClick={() => {
                store().setQuery('');
                setHistoryIdx(-1);
                inputRef.current?.focus();
              }}
            >
              <Icon name="x" size={14} />
            </button>
          )}
          <button
            className={`fable-search-toggle${matchCase ? ' is-active' : ''}`}
            title="Match case"
            aria-pressed={matchCase}
            onClick={() => store().toggleMatchCase()}
          >
            Aa
          </button>
        </div>

        <div className="fable-search-tools">
          <MenuButton
            title="Change sort order"
            open={openMenu === 'sort'}
            onToggle={() => setOpenMenu((m) => (m === 'sort' ? null : 'sort'))}
            onClose={() => setOpenMenu(null)}
            button={<ArrowUpDown size={15} strokeWidth={1.75} />}
          >
            {(Object.keys(SEARCH_SORT_LABELS) as SearchSortOrder[]).map((key) => (
              <button
                key={key}
                className={`fable-menu-item${sort === key ? ' is-checked' : ''}`}
                onClick={() => {
                  store().setSort(key);
                  setOpenMenu(null);
                }}
              >
                {SEARCH_SORT_LABELS[key]}
              </button>
            ))}
          </MenuButton>

          <button
            className={`fable-icon-btn${collapsed ? ' is-active' : ''}`}
            title={collapsed ? 'Expand results' : 'Collapse results'}
            onClick={() => store().toggleCollapsed()}
          >
            <ChevronsDownUp size={15} strokeWidth={1.75} />
          </button>

          <MenuButton
            title="More options"
            open={openMenu === 'more'}
            onToggle={() => setOpenMenu((m) => (m === 'more' ? null : 'more'))}
            onClose={() => setOpenMenu(null)}
            button={<Ellipsis size={16} strokeWidth={1.75} />}
          >
            <button
              className={`fable-menu-item${moreContext ? ' is-checked' : ''}`}
              onClick={() => {
                store().toggleMoreContext();
                setOpenMenu(null);
              }}
            >
              Show more context
            </button>
            <button
              className={`fable-menu-item${explain ? ' is-checked' : ''}`}
              onClick={() => {
                store().toggleExplain();
                setOpenMenu(null);
              }}
            >
              Explain search term
            </button>
            <button className="fable-menu-item" disabled={fileCount === 0} onClick={copyResults}>
              Copy search results
            </button>
          </MenuButton>
        </div>
      </div>

      {explainText !== '' && (
        <pre className="fable-search-explain" aria-label="Query explanation">
          {explainText}
        </pre>
      )}

      <div className="fable-search-count">
        {query.trim() === ''
          ? 'Search across all notes'
          : running
            ? 'Searching…'
            : fileCount === 0
              ? 'No matches'
              : `${fileCount} matching file${fileCount === 1 ? '' : 's'}`}
      </div>

      <div className="fable-search-results">
        {results.map((r) => (
          <FileResultGroup
            key={r.path}
            app={app}
            result={r}
            collapsedGlobally={collapsed}
            collapsed={collapsedFiles.has(r.path)}
            onToggle={() => toggleFile(r.path)}
          />
        ))}
      </div>
    </div>
  );
}

/* -- per-file result group --------------------------------------------------- */

function FileResultGroup({
  app,
  result,
  collapsedGlobally,
  collapsed,
  onToggle,
}: {
  app: App;
  result: SearchFileResult;
  collapsedGlobally: boolean;
  collapsed: boolean;
  onToggle: () => void;
}) {
  const file: TFile | null = app.vault.getFileByPath(result.path);
  const name = file ? (file.extension === 'md' ? file.basename : file.name) : result.path;
  const folder = parentPath(result.path) ?? '';
  const showMatches = !collapsedGlobally && !collapsed && result.matches.length > 0;

  const openAt = (match?: SearchFileResult['matches'][number]): void => {
    app.workspace.openFile(result.path, {
      active: true,
      ...(match ? { eState: { match: match.position } } : {}),
    });
  };

  return (
    <div className="fable-search-file">
      <div className="fable-search-file-title" onClick={() => openAt(result.matches[0])}>
        <button
          className="fable-search-file-chevron"
          title={collapsed ? 'Expand' : 'Collapse'}
          onClick={(e) => {
            e.stopPropagation();
            onToggle();
          }}
        >
          <Icon name={collapsed ? 'chevron-right' : 'chevron-down'} size={14} />
        </button>
        <span className="fable-search-file-name">
          <Highlighted text={name} highlights={result.titleHighlights ?? []} />
        </span>
        {folder !== '' && <span className="fable-search-file-folder">{folder}</span>}
        {result.matches.length > 0 && (
          <span className="fable-search-file-count">{result.matches.length}</span>
        )}
      </div>
      {showMatches && (
        <div className="fable-search-file-matches">
          {result.matches.map((m, i) => (
            <div
              key={i}
              className="fable-search-match"
              onClick={() => openAt(m)}
              title="Open at this match"
            >
              <Highlighted text={m.context} highlights={m.highlights} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* -- highlighted text -------------------------------------------------------- */

function Highlighted({ text, highlights }: { text: string; highlights: Array<[number, number]> }): ReactNode {
  if (highlights.length === 0) return text;
  const parts: ReactNode[] = [];
  let cursor = 0;
  highlights.forEach(([rs, re], i) => {
    const s = Math.max(0, Math.min(rs, text.length));
    const e = Math.max(s, Math.min(re, text.length));
    if (s > cursor) parts.push(text.slice(cursor, s));
    parts.push(
      <span key={i} className="search-result-match-highlight">
        {text.slice(s, e)}
      </span>,
    );
    cursor = e;
  });
  if (cursor < text.length) parts.push(text.slice(cursor));
  return <>{parts}</>;
}

/* -- lightweight dropdown menu ---------------------------------------------- */

function MenuButton({
  title,
  open,
  onToggle,
  onClose,
  button,
  children,
}: {
  title: string;
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  button: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="fable-menu-anchor">
      <button className={`fable-icon-btn${open ? ' is-active' : ''}`} title={title} onClick={onToggle}>
        {button}
      </button>
      {open && (
        <>
          <div className="fable-menu-backdrop" onClick={onClose} />
          <div className="fable-menu-popover" role="menu">
            {children}
          </div>
        </>
      )}
    </div>
  );
}

export const searchViewDefinition: ViewDefinition = {
  type: 'search',
  icon: 'search',
  displayName: 'Search',
  component: SearchView,
};
