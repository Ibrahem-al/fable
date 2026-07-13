# W5a — Full-text search — report

**Agent:** W5a (search) · **Date:** 2026-07-12
**Result:** Query engine + search sidebar view + embedded `query` blocks are complete and verified. `tsc` 0 errors in owned files, `vitest` 55/55 in my suite (357/357 whole project at last run), `vite build` clean, live browser QA against the demo vault with **0 console errors**. **state.query hand-off: DONE** (W5c contract — see §1a).

Screenshot: `.build/w5a-search-view.png` (sidebar running `tag:#fable/guide task-todo:`).

---

## 1. Implemented

**Owned files** (`app/src/features/search/`):
- `query.ts` — frozen AST types + a tolerant recursive-descent **parser** (`parseQuery`), `isEmptyQuery`, and the public barrel re-exporting `runSearch`/`renderQueryBlock`/`explainQuery`.
- `evaluate.ts` — the **planner + streaming evaluator** (`runSearch`) and the embedded-block renderer (`renderQueryBlock`).
- `explain.ts` — `explainQuery` (the "Explain search term" breakdown).
- `search-view.tsx` — the React sidebar view.
- `search-store.ts` — zustand view-state store + `openGlobalSearch(app, query?)` + `consumePendingLeafQuery(app)`.
- `search.css`, `index.ts`, `__tests__/parser.test.ts`, `__tests__/evaluate.test.ts`, `__tests__/handoff.test.ts`.

**Grammar (digest-ui §4, all rows):** bare terms (whitespace = AND), `"phrases"` with `\"` escape, `OR`, `-`negation of a term/group/operator, `( )` grouping + nesting, `/regex/` (JS flavour, flags captured), operators `file: path: content: tag: line:() block:() section:() task: task-todo: task-done: match-case: ignore-case:`, and property queries `[name]` `[name:value]` `[name:null]` `[d:<5]` `[d:>5]` `[status:Draft OR Published]` (value is itself a mini-query). Precedence: whitespace binds tighter than `OR`; `-` negates the following atom. The parser **never throws** on half-typed input (live per-keystroke evaluation).

**Evaluator / planner (ARCHITECTURE §6):**
- Boolean AST evaluation per file; a file matches iff the whole expression is true.
- **Planner narrows candidates with zero content reads:** required `tag:` predicates on the AND spine intersect the cache `tagIndex` (hierarchy-inclusive); required `file:`/`path:` substrings pre-filter names. `astNeedsContent` skips reading bodies entirely for pure `tag:`/`file:`/`path:`/`[property]` queries.
- **Streaming + cancellable:** iterates candidates, reads `vault.cachedRead` only when needed, yields every 50 files, and honours an `AbortSignal` so superseded searches stop.
- Structural ops (`line/block/section/task*`) evaluate the arg sub-query against units sliced from the cache's `sections`/`headings`/`listItems` offsets. `tag:` uses inline + frontmatter tags (hierarchy-inclusive). `[property]` reads frontmatter (case-insensitive keys, `tag/tags` + `alias/aliases` merged, numeric compare, value sub-queries). Canvas `.canvas` text is extracted for content search.
- Case-insensitive by default; `matchCase` option + per-term `match-case:`/`ignore-case:` overrides.
- Highlights collected from **positive (non-negated)** leaves → per-line snippets with `[start,end)` ranges; title highlights for `file:`/`path:`. Match `position` is an absolute file offset → drives `eState.match` click-to-open-at-match (verified offset-exact in tests).

**Search sidebar view (digest-ui §4.4):** input with session history (↑/↓ cycles, Enter commits), **Match case** toggle (Aa), sort dropdown (6 orders), **Collapse results**, **Show more context** (±1 line), **Explain search term** panel, **Copy search results** (→ `- [[file]]` markdown), grouped-by-file collapsible results with highlighted snippets + folder labels + per-file match counts, a **matching-file count** in the pane, 150 ms input debounce, live re-run on `metadataCache` `resolved` / vault `rename`/`delete` (debounced), and click-to-open (file title opens; snippet opens at the match). Durable state lives in the store so switching sidebar tabs never loses the query/results.

**Commands:** kept `global-search:open` (id + `Mod+Shift+F` + ribbon/sidebar wiring intact) and added `global-search:open-with-query` (consumes a pending `state.query` hand-off first, else seeds from the active editor selection, else just reveals + focuses).

### 1a. `state.query` hand-off (W5c contract) — **DONE**

Per the coordinator's mid-wave request and `.build/reports/w5c-panes.md` ("Integrator / sibling requests" #2): W5c's Tags pane seeds `state.query` (e.g. `tag:#fable/guide`) onto the `search` leaf via `setLeafState`, then dispatches `global-search:open-with-query`, falling back to `revealSidebarView('search')`. Both channels are now consumed, consume-then-clear (mirrors the editor's eState contract), each firing exactly once:

- **Command path (primary):** `global-search:open-with-query` calls `consumePendingLeafQuery(app)` — scans `getLeavesOfType('search')` for a non-empty string `state.query`, clears it off the leaf, and routes it into `openGlobalSearch`. This runs **synchronously before React flushes the view's effects**, which matters: without command-side consumption, the command's editor-selection fallback could clobber the seeded query. A pending hand-off always beats the selection.
- **View path (fallback):** `search-view.tsx` consumes `props.state.query` in an effect on mount/state-change — populates the input, **bypasses the 150 ms debounce** (search runs immediately), pushes history, clears the leaf state, and focuses the input. Covers the command-less path (`setLeafState` + reveal only) and a query persisted un-consumed across a reload.
- Both consumers are idempotent, so the benign double-consume race (command first, then a stale-props effect) is harmless.

Verified three ways in the browser (all **0 console errors**): (1) executing W5c's exact `openTagSearch` dispatch sequence → input `tag:#fable/guide`, 8 matching files, leaf `state.query` cleared, input focused; (2) command-less fallback (`setLeafState` + `revealSidebarView` only) → input `tag:#meeting`, 1 file, leaf cleared; (3) **real user journey** — clicked the `meeting` node in W5c's live Tags pane (`.fable-tag-name`) → search pane populated + "1 matching file" (Fable Kickoff). Unit-locked in `__tests__/handoff.test.ts` (5 tests: consume-then-clear/fire-once, null on absent/blank/non-string, multi-leaf scan, `openGlobalSearch` seed+reveal+focus semantics).

**Embedded `query` blocks:** `renderQueryBlock(app, source, el)` satisfies W3b's reading-renderer contract (dynamic `import('@/features/search/query')` → `mod.renderQueryBlock`). Renders count + file links + up to 3 snippets, live-updates on cache changes, returns a dispose fn. Verified in-browser on the demo `Search and Queries.md` block.

---

## 2. Verification

| Check | Result |
|---|---|
| `npx tsc --noEmit` (my files) | **0 errors** |
| `npx vitest run src/features/search` | **55 passed** (26 parser + 24 evaluator + 5 hand-off) |
| `npx vitest run` (whole project) | **357 passed** (168 baseline preserved; siblings' suites included) |
| `npx vite build` | **clean, exit 0** (900 kB warning is the pre-existing CM6/markdown-it chunk) |
| Perf: cold 5k-file content scan | **318 ms** (< 700 ms budget, ARCHITECTURE §10) |
| Perf: tag-narrowed query over 5k files | **< 300 ms**, exactly 100 hits (planner skips the rest) |
| Browser: view mounts + input focuses on `global-search:open` | ✅ |
| Browser: `tag:#fable/guide` | 8 files (7 Guide + Getting Started), grouped rows |
| Browser: `truth` | 4 files, 4 highlights, snippet = the Kickoff callout quote |
| Browser: `[rating:>4]` | 1 file (Tags and Properties), no body snippet — correct |
| Browser: `/\d{4}-\d{2}-\d{2}/` | 4 files, 8 highlights |
| Browser: `tag:#fable/guide task-todo:` (cache + content AND) | 1 file (Tasks and Lists) |
| Browser: embedded `query` block in Reading view | "8 results" via `renderQueryBlock` |
| Browser: W5c hand-off — exact dispatch / command-less fallback / real Tags-pane click | all 3 pass (§1a) — input populated, search runs immediately, leaf `state.query` cleared, input focused |
| Browser: console errors from my code | **0** |

Tests cover the full `demo-vault/Guide/Search and Queries.md` cheat sheet, `tag:` hierarchy inclusivity, every property form, regex edges, case sensitivity (toggle + operators), snippet/offset fidelity (`content.slice(pos)` === match), canvas content, sorting + limit, and the two perf scenarios.

**Browser-QA note on the shared harness:** the Playwright MCP browser is shared with sibling wave agents who were concurrently navigating the single tab (it drifted between ports 5173/5174/5175/5207 and a W5d canvas harness on 8099). I pinned a dedicated tab and drove interactions through `evaluate` (dispatching real `input` events through the same React onChange→store→debounce→runSearch path a keystroke uses); all confirmations above are on a live Fable instance serving my source. A left dev server remains on :5174.

---

## 3. Integrator / coordination requests

1. **No blocking requests.** No new/bumped deps, no `core/types.ts` edits, no token/icon changes, no edits outside owned files.
2. **Tag-click pre-fill — RESOLVED for W5c (state.query hand-off, §1a); remaining gap is W3b only.** W5c's Tags pane now works end-to-end. W3b's editor tag pills (`lp-widgets.ts`) and reading-renderer tag links still fire `global-search:open-with-query` **without** seeding `state.query`, so an editor tag click opens + focuses search but cannot know which tag was clicked (the info never leaves W3b). Two equivalent one-line fixes on W3b's side, either works with zero W5a changes: seed `state.query` exactly like W5c's `openTagSearch`, or call the exported `openGlobalSearch(app, 'tag:#<tag>')` from `@/features/search`. Flagging for W6 wiring.
3. **FYI — additive-only type extensions in my owned `query.ts`.** The frozen *function signatures* (`parseQuery`/`runSearch`/`explainQuery`/`renderQueryBlock`) are unchanged. I added backward-compatible optional fields I both produce and consume: `SearchMatchRange.highlights`, `SearchFileResult.titleHighlights?`, `SearchOptions.{signal?,contextLines?,limit?}`, and `QueryNode` property `matchNull?`. No external consumer constructs these, so nothing breaks (W5b's `parseQuery`/`runSearch` and W3b's `renderQueryBlock` usage are unaffected).

---

## 4. Deferred (with why)

- **Bookmarking search results** (digest-ui §4.4 "Results can be bookmarked") — needs a "search" bookmark type owned by W5g; deferred to bookmarks integration (W5g/W6).
- **Richer "Copy search results"** — currently copies `- [[file]]` per hit; Obsidian nests matched lines. Sufficient for v1; can enrich later.
- **In-note find & replace** (`Ctrl+F`/`Ctrl+H`) — explicitly W3b's editor scope per MODULES, not this module.
- **Reading-view precise scroll for embedded-block snippet clicks** rides the same `eState.match` channel; Live Preview scrolls precisely today (per W4), Reading view is W6's source-line→DOM map.
