# W3c — workspace-shell — build report

**Builder:** W3c (workspace-shell) · **Date:** 2026-07-12
**Scope:** the frame — layout tree store, workspace.json persistence, ribbon/sidebars/tabs/view-headers/status bar, file-explorer power features, per-tab navigation history. Implements `WorkspaceAPI` (frozen `core/types.ts`); features consume only that surface, W3c's own chrome casts `app.workspace` → `WorkspaceService` for the richer methods.

Verification bar met: **`npx tsc --noEmit` clean project-wide**, **`npx vitest run` 82/82 green** (29 new W3c tests), **`npx vite build` succeeds**, live shell renders under StrictMode.

## Implemented

**Layout tree store** (`tree-ops.ts`, pure + exhaustively unit-tested)
- Splits right/down with arbitrary nesting: sibling-insert when the parent axis matches, perpendicular-wrap otherwise. `direction:'vertical'`=row, `'horizontal'`=column (workspace.json convention).
- `moveLeaf` (drag reorder + drag between groups), `removeLeaf` with normalization (prunes empty tab groups, unwraps single-child splits, flattens same-axis nesting, main always keeps an empty leaf), `splitMoveLeaf` (drag-to-split).
- Pinned tabs (`setLeafPinned`; openFile never replaces a pinned tab), active-leaf tracking, split `sizes[]` with drag-resize (`resizeSplitChild`, min-clamped).

**Per-tab navigation history** (`history.ts`, immutable + tested): independent back/forward stack per leaf, forward-truncation on new nav, 50-entry cap, eState carried per entry. Seeded for every leaf on restore; wired to view-header buttons + `workspace:go-back/forward` (with `checkCallback` availability).

**Open behaviors + modifier matrix** (`modifiers.ts`, digest §1.6): none=active tab, Mod=new tab, Mod+Alt=split, Mod+Alt+Shift=new window→split fallback. "Always focus new tabs" honored. `openLinkText` resolves `#heading`/`#^block` subpaths to a scroll line via the metadata cache and passes it as `eState`.

**workspace.json persistence** (`persist.ts`): tolerant reads (never throws; coerces/defaults bad nodes), unknown-key preservation on nodes (object reuse) and top level (`ConfigStore.mergeSave`), `pinned` + `sizes` round-trip (sizes dropped if length ≠ children). Debounced 500 ms writes.

**Shell chrome**: ribbon (data-driven registry `addRibbonAction`, shows only actions whose command is registered); collapsible+resizable left/right sidebars with collapse rail; tab bar with drag-reorder, drag-between-groups, drag-to-split drop zones (left/right/up/down/center), middle-click close, per-tab context menu (close / close-others / close-to-right / pin / split), tab-group options menu; per-leaf view header (back/forward, title, Reading/Editing toggle, more-options); status bar with registration API (`addStatusBarItem`) + interactive editing-mode indicator + live word/char/backlink/note counts. Shared context-menu layer (`menu.tsx`), viewport-clamped, dismiss on outside-click/Escape.

**File explorer power features**: full context menus (file: open-in-new-tab/split, rename, duplicate, delete, copy link/path; folder: new note/folder/canvas, rename, delete, copy path), inline rename, drag-drop move via `vault.rename` (guards self/descendant), 6 sort orders, collapse-all/expand-all, reveal-active-file (expand ancestors + scroll). New-tab/empty view shows recent files + quick actions.

**Commands registered** (`commands.ts`): `workspace:split-right/-down`, `:new-tab`(Mod+T), `:close-tab`(Mod+W), `:close-others`, `:reopen-closed-tab`(Mod+Shift+T), `:toggle-pin`, `:next-tab`(Ctrl+Tab), `:previous-tab`(Ctrl+Shift+Tab), `:go-back`(Alt+←), `:go-forward`(Alt+→), `:toggle-left/right-sidebar`, `app:go-to-tab-1..8`(Mod+1..8)/`-last`(Mod+9), `file-explorer:new-file/new-folder/reveal-active-file`, `theme:toggle-color-scheme`.

**Resilience**: added a per-leaf React error boundary (`error-boundary.tsx`) in `LeafHost` — a view that throws during render shows a fallback in its own pane instead of blanking the workspace.

## Stubs / deferred (why)
- **Stacked tabs ("Stack notes")** — P2, niche. **Saved workspaces / workspaces.json** — P2. **Pop-out windows** — P1 desktop-only; Mod+Alt+Shift falls back to split (no OS windows on web). **Linked views ("Open linked view")** — P1. **Multiple tab groups per sidebar** — the tree supports it; `Sidebar` renders the first group only. **workspace-mobile.json** — P2. **Folder note counts** — not in the W3c file-explorer mandate line; omitted to avoid scope creep.

## Integrator / sibling requests
1. **BLOCKING (W3b editor bug):** `editor/markdown-view.tsx` (its Live Preview) attaches **block decorations via a ViewPlugin** → throws `RangeError: Block decorations may not be specified via plugins` + a `TilePointer` error inside CM6's async rAF measure loop. Because it's async (not a React render error) my error boundary cannot catch it; when markdown editors mount/update it intermittently blanks the page. Block widgets must come from a `StateField` (or `EditorView.decorations` with `{block:true}` provided via a field). The shell itself is unaffected until an editor mounts.
2. **Icon map (ui/icon.tsx, nice-to-have):** add Lucide ids `columns-2`, `rows-2`, `locate` so the command-palette icons for `workspace:split-right/-down` and `file-explorer:reveal-active-file` don't fall back to the generic file glyph. (Menu glyphs already use direct-import `iconNode`, so menus are fine.)
3. **W5f KeymapManager attach:** my commands declare default hotkeys but nothing dispatches keystrokes yet; the boot-time `createKeymapManager(app)` attach (integrator adds the call when W5f lands) is needed to make them live. Until then all commands are reachable via UI/palette.
4. **eState contract for W3b:** `openFile`/`openLinkText` write `eState` (`{line?, match?}`) into the markdown leaf's `state.state.eState`; W3b should consume it on mount (scroll/highlight) then clear via `setState({eState: undefined})`.
5. **Extensibility (non-blocking):** `addRibbonAction` (workspace-store) and `addStatusBarItem` (status-bar) exist for plugin segments, but features can't import W3c internals per the import rules — a future public passthrough would be needed if plugins should add ribbon/status items.

## Verification
- `npx tsc --noEmit` → clean (0 errors) across the whole project.
- `npx vitest run` → 82 passed (6 files). New: `__tests__/tree-ops.test.ts` (14: splits right/down/nested, move, remove+normalize, flatten, pin, sizes), `persist.test.ts` (9: tolerance, round-trip, unknown-key + pinned + sizes fidelity), `history.test.ts` (6: push/back/forward/truncate/cap/immutability).
- `npx vite build --outDir .tmp-dist-w3c` → built OK (pre-existing 900 KB chunk warning is the whole-app bundle, not a W3c regression).
- Live (Playwright, `npm run dev`): shell renders fully under StrictMode — 9 ribbon buttons, 2 sidebars + resize handles, tab bar, view headers, full file tree incl. `Fable Board.canvas`, status bar with live "Live Preview" indicator + counts. Confirmed working: new tab, tab-group menu, **split-right → 2 panes + gutter side-by-side**, sidebar collapse → rail. No W3c console errors (only the W3b editor errors above).

## Needs browser QA (deferred to W6)
Drag-reorder tabs / drag-between-groups / drag-to-split drop zones and file-explorer drag-move are wired but need human drag QA (Playwright synthetic DnD is unreliable). Layout persistence round-trip needs the FSA/desktop adapter (memory adapter resets files on reload) — verify via `app.config.load('workspace')` before/after reload once W3a's picker flag lands. Inline rename, duplicate, delete-to-trash, copy link/path, reveal-active-file, per-tab back/forward across real navigation all merit a manual pass.
