# Fable — Module Ownership & Contracts (the parallel-build map)

**Author:** W2 architect · 2026-07-12 · Companion to `.build/ARCHITECTURE.md`.
Scaffold state: `app/` compiles, builds, tests green, and renders the demo vault. Every path below exists; per-file status is marked **DONE** (don't rewrite), **WORKING-MINIMAL** (extend in place), or **STUB** (contract comments in file; implement).

## 0. Rules that keep 12 agents out of each other's diffs

1. **Ownership is per-file and exclusive.** You may create/edit ONLY files listed under your module (plus new files inside your owned folders, plus your own `__tests__/`). Nothing else — not "just one line."
2. **Integrator-owned files (builders NEVER edit):** `app/package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `src/main.tsx`, `src/app-init.ts`, `src/vite-env.d.ts`, `src/core/types.ts`, `src/core/{events,paths,fuzzy,json,registry,app}.ts`, `src/ui/*` (app-context, icon, stub-view), `src/styles/tokens.css`, `src/styles/base.css`, `src/demo/demo-vault-data.ts`, `app/demo-vault/*` (QA fixtures). Need a change there (new shared type, new token, new dependency, new icon name)? Post the request in your report; the integrator applies it.
3. **Import direction:** `core` imports nothing app-level. `editor`/`workspace` import `core` + `ui`. `features/*` import `core` + `ui` and call ONLY the public surfaces `app.workspace` (WorkspaceAPI), `app.renderer`, `app.commands`, `app.views`, `app.settings`, `app.vault`, `app.metadataCache`. Features never import other features' files — single sanctioned exception: anything may `import { parseQuery, runSearch } from '@/features/search/query'` (W5b graph filter, W5g embedded uses).
4. **Ship by registering, not by editing shared files:** views via `app.views.register(def)`, commands via `app.commands.register(cmd)`, from YOUR files. Your module's `register*(app)` entry is already called in `app-init.ts`.
5. **Replace stubs cleanly:** stub views come from `ui/stub-view.tsx` — replace the `makeStubView(...)` call in YOUR `index.ts` with your real `ViewDefinition`; don't edit `stub-view.tsx`.
6. **Compat discipline:** on-disk formats are the digests' law. Read tolerantly (never throw on weird JSON/YAML; preserve unknown keys — see `ConfigStore.mergeSave`, `parseCanvas`, `parseWorkspaceLayout` as models), write conservatively (2-space JSON, only keys you own).
7. **State/events:** core objects expose `on(event, cb) => unsubscribe`. React reads via `useSyncExternalStore` or small `useState`+effect bridges (see `file-explorer.tsx`, `status-bar.tsx` as models). Never setState from render.
8. **Verify before returning:** `npm run typecheck && npm run build && npm test` from `app/`, plus your module's standalone check below. Report honestly.

---

## W3a — vault-core

**Mission:** storage adapters, vault store fidelity, OFM scanner fidelity, metadata cache scale + unlinked mentions, link auto-update, property types.

**Owned files** (`app/src/core/...`):
- `vault/memory-adapter.ts` (DONE — reference semantics; extend only compatibly)
- `vault/fsa-adapter.ts` (STUB → full FSA impl per in-file contract)
- `vault/tauri-adapter.ts` (STUB → JS side; dynamic-import @tauri-apps/* only — W7 lands the Rust side; coordinate via the contract already in `src-tauri/src/lib.rs`)
- `vault/vault.ts` (WORKING-MINIMAL → link auto-update on rename/move, attachment-folder resolution, unique-name generation, granular folder-rename events)
- `metadata/ofm-scan.ts` (WORKING-MINIMAL → fidelity hardening; keep the exported signature)
- `metadata/frontmatter.ts` (WORKING-MINIMAL → types.json property registry, targeted YAML edits)
- `metadata/cache.ts` (WORKING-MINIMAL → chunked init, IndexedDB persistence P1, unlinked-mention API, smarter re-resolution)
- `metadata/link-resolution.ts` (WORKING-MINIMAL)
- `settings/config-store.ts` (DONE), `settings/settings-store.ts` (WORKING-MINIMAL → persistence polish; coordinate DOM-application extension points with W5e)
- New: `core/vault/attachments.ts`, `core/metadata/types-registry.ts`, `core/metadata/persist-idb.ts`, `core/__tests__/*`

**Public interface:** exactly `Vault`, `VaultAdapter`, `MetadataCache`, `SettingsStore`, `ConfigStore` from `core/types.ts` — those signatures are frozen; propose additions via integrator. Key additions you must implement behind existing methods:
```ts
// vault.ts — rename() must gain (per settings.app.alwaysUpdateLinks):
//   rewrite [[wikilinks]], [Md](links) and ![[embeds]] vault-wide on app-initiated
//   rename/move, using metadataCache backlinks + fileToLinktext; external renames must NOT.
// cache.ts — new public members (already sketched in MODULES contract):
getUnlinkedMentions(file: TFile): Promise<Map<VaultPath, Pos[]>>; // name+alias raw-text scan, excluded files omitted
onProgress?: (indexed: number, total: number) => void;            // initial-scan progress for W3c status bar
```

**Integration points:** everything downstream reads you through `app.*`. W5c consumes `getUnlinkedMentions`. W7 consumes the tauri-adapter contract.

**Verify standalone:** `npm test` (extend `core.test.ts` cases into your own files); FSA adapter: `npm run dev` in Chromium, temporary boot flag (ask integrator) or a console hook `window.__fableOpenFolder()` you expose from your files; confirm a real Obsidian vault opens, external edits reflect < 2.5 s, `.obsidian` stays hidden, rename rewrites links.

---

## W3b — editor

**Mission:** the editing experience — Live Preview above all (ARCHITECTURE §5 is your spec), Reading view pipeline, modes, autocomplete, editor commands.

**Owned files** (`app/src/editor/...`):
- `index.ts` (WORKING-MINIMAL → assign `app.getActiveEditor`, register editor commands)
- `markdown-view.tsx` (WORKING-MINIMAL → modes, external-change intake, per-leaf EditorState retention, inline title, eState scroll)
- `cm/setup.ts` (WORKING-MINIMAL → Compartments for reactive settings, fold gutter, list continuation, auto-pair markdown, paste pipeline)
- `cm/ofm-language.ts` (STUB → lezer OFM extensions; node names in-file)
- `cm/live-preview.ts` (STUB → the crown jewel; per-construct table in ARCHITECTURE §5)
- `reading/renderer.ts` (WORKING-MINIMAL → OFM markdown-it plugins; output DOM contract below)
- `reading/reading-view.tsx` (minimal → wire into markdown-view for mode 'preview')
- `autocomplete.ts` (STUB → `[[`/`#`/`/` sources; use `core/fuzzy.ts`)
- New files under `src/editor/**` freely (widgets/, plugins/, commands.ts, editor.css)

**Public interface (consumed by others — keep stable):**
```ts
registerEditorModule(app: App): void;                       // index.ts (already wired)
app.renderer.render(md, el, sourcePath): Promise<void>;     // MarkdownRenderer (types.ts)
app.getActiveEditor(): EditorContext | null;                // types.ts shape
// Rendered-DOM contract (W5c/W5d/W5g style + interact against these):
//  internal links:  <a class="internal-link" data-href="Note#Head">, + .is-unresolved
//  tags:            <a class="tag" data-tag="#x/y">
//  tasks:           <input class="task-list-item-checkbox" data-task=" |x|/...">
//  callouts:        <div class="callout" data-callout="tip" data-callout-fold="+|-">
//  embeds:          <div class="internal-embed" data-src="...">
// Link clicks inside anything you render must call app.workspace.openLinkText
// with the digest-ui §1.6 modifier matrix mapped to OpenFileOptions.
```
**Commands to register:** `markdown:toggle-preview` (Mod+E), `markdown:toggle-source`, `editor:toggle-bold` (Mod+B), `editor:toggle-italic` (Mod+I), `editor:toggle-highlight`, `editor:insert-wikilink` (Mod+K), `editor:toggle-checkbox` (Mod+L), `editor:fold-all` / `editor:unfold-all`.

**Integration points:** W3c renders your view type `markdown` and calls `setLeafState` for mode persistence (`{file, mode, source}`); W5a needs `eState.match` highlighting; W5f slash menu lists editor commands; embedded ```query``` blocks call W5a's `renderQueryBlock` (import allowed).

**Verify standalone:** `npm run dev` → walk EVERY demo-vault Guide note in all three presentations; cursor-reveal per construct; checkbox click writes through (watch status-bar counts); `![[fable-logo.svg|120]]` renders sized; `[[Roadmap 2027]]` renders unresolved and click creates it; typecheck/build/tests green.

---

## W3c — workspace-shell

**Mission:** the frame — tabs/splits/sidebars/ribbon/status/view-headers, layout persistence, file-explorer power features, navigation history.

**Owned files** (`app/src/workspace/...`):
- `workspace-store.ts`, `persist.ts`, `index.ts` (WORKING-MINIMAL → splits, drag, pinning, history, eState, workspaces.json hooks)
- `components/app-shell.tsx`, `ribbon.tsx`, `sidebar.tsx`, `pane-host.tsx`, `file-explorer.tsx`, `status-bar.tsx`, `empty-view.tsx` (WORKING-MINIMAL)
- `workspace.css` (yours)
- New files under `src/workspace/**` (view-header.tsx, tab-menu.tsx, resize.ts, history.ts, ...)

**Public interface:** `WorkspaceAPI` in `core/types.ts` — frozen; implement the TODOs behind it (`split` option, `eState` scroll contract with W3b, pinning honored by `openFile`). Additions (already expected by others):
```ts
// pane-host must render a VIEW HEADER per leaf (title, back/forward, more-options)
// and expose ephemeral navigation:
interface LeafHistoryEntry { state: ViewStateOf; eState?: EphemeralState }
// commands to register: workspace:split-right, workspace:split-down,
// workspace:close-tab (Mod+W), workspace:new-tab (Mod+T),
// workspace:reopen-closed-tab (Mod+Shift+T), workspace:next-tab (Ctrl+Tab),
// workspace:previous-tab (Ctrl+Shift+Tab), workspace:go-back (Alt+ArrowLeft),
// workspace:go-forward (Alt+ArrowRight), app:go-to-tab-1..8/last
```
File-explorer: context menu (new note/folder/canvas via `canvas:new-file` command, rename inline, delete per trashOption), drag-drop move (vault.rename), sort menu (6 orders), reveal-active-file.

**Integration points:** every view renders inside your `LeafHost`; W5f palette/switcher mount via your `openModal`; W3a's `onProgress` feeds your status bar; W3b's mode toggle sits in your view header.

**Verify standalone:** `npm run dev` → open 4+ tabs, split right/down, drag tabs between groups, pin, resize + collapse sidebars, reload page → EXACT layout restored (memory adapter resets files, so verify via console `app.config.load('workspace')` before reload vs after — or ask integrator for the FSA flag once W3a lands); close-all shows empty view; typecheck/build/tests green.

---

## W4 — integration checkpoint (integrator agent)

Wire W3a/b/c outputs, resolve type-contract friction (sole editor of `core/types.ts`), update `app-init.ts` boot flags (FSA picker), smoke-run the demo + a real vault, fix build. No feature work.

**W4 landed (2026-07-12). Contract changes for the W5 fleet:**
- **`core/types.ts` `MetadataCache` — ADDITIVE.** Added `getUnlinkedMentions(file): Promise<Map<VaultPath, Pos[]>>` (W5c consumes) and optional `onProgress?(indexed, total)`. Both were already implemented on `MetadataCacheImpl`; now callable through `app.metadataCache`. No breaking change.
- **`core/app.ts` wiring.** `MetadataCacheImpl` now gets `getExcludedFilters: () => settings.app.userIgnoreFilters`; `vault.setLinkUpdate({...})` is wired so app-initiated rename/move rewrites links vault-wide (verified: wikilink + embed + md-link all rewrite). Nothing for W5 to do.
- **Vault-open UX (new `src/vault-boot.ts`, integrator-owned).** Commands `app:open-vault-folder` (Chromium FSA only), `app:reopen-last-vault`, `app:open-demo-vault`; a ribbon action + New-tab buttons appear only when available. Switching a vault re-runs `initApp(adapter)` and `main.tsx` re-renders (in-app remount, not a page reload). **W5 note:** don't cache `app` across a vault switch — read it live; `getApp()` returns the current app.
- **Dev handle.** `window.app` is exposed in dev builds only (`import.meta.env.DEV`) for console/QA. Features must still use `app.*` APIs.
- **Deferred to W5f/W6:** `createKeymapManager` is still a throwing W5f stub, so no global hotkey dispatch is wired yet (all commands reachable via UI/palette). The boot attach point is ready in `app-init.ts` for W6 once W5f lands.

---

## W5a — search

**Owned:** `app/src/features/search/**` (`index.ts` STUB, `query.ts` types-DONE/functions-STUB, + new `search-view.tsx`, `evaluate.ts`, `explain.ts`, `search.css`, tests).
**Public interface (frozen types in `query.ts`):** `parseQuery(src): QueryNode`, `runSearch(app, query, opts): Promise<SearchFileResult[]>`, `explainQuery(q): string`, plus `renderQueryBlock(app: App, source: string, el: HTMLElement): () => void` (returns dispose; W3b calls it for ```query``` blocks).
**View/commands:** replace stub view `search`; command `global-search:open` (already registered — keep id), add `global-search:open-with-query`.
**Grammar/UI spec:** digest-ui §4 tables verbatim; planner design ARCHITECTURE §6.
**Verify:** every table row from `demo-vault/Guide/Search and Queries.md` returns correct files; `tag:#fable/guide` hierarchy-inclusive; `[rating:>4]` hits Tags and Properties; regex + `-()` precedence cases; 150 ms debounce visible in dev; perf: synthetic 5k-file vault (generate in a test) < 700 ms cold.

## W5b — graph

**Owned:** `app/src/features/graph/**` (`index.ts` STUB, `graph-data.ts` types-DONE/builder-STUB, + `graph-view.tsx`, `renderer.ts`, `forces.ts`, `graph-settings.tsx`, `graph.css`, tests).
**Public interface:** `buildGraphData(app, opts): GraphData` (frozen); views `graph` + `localgraph`; commands `graph:open`, `graph:open-local` (ids fixed).
**Spec:** digest-ui §6 (filters/groups/display/forces, `graph.json` observed schema typed in `graph-data.ts`, node-radius ∝ inbound refs, hover neighbor highlight, ghost nodes unless hideUnresolved). d3-force + canvas 2D per ARCHITECTURE §1.
**Verify:** demo vault graph shows 11 notes + ghost `Roadmap 2027`/`2026-07-13`/`Plugin API`; Welcome node visibly largest; toggling Tags adds `#fable/*` hubs; drag/zoom/hover smooth; `graph.json` written only with known keys changed; local graph depth 1↔2 correct for `Fable Kickoff`.

## W5c — panes (backlinks / outgoing / tags / outline)

**Owned:** `app/src/features/panes/**` (`index.ts` STUB → + `backlinks-view.tsx`, `outgoing-view.tsx`, `tags-view.tsx`, `outline-view.tsx`, `panes.css`, tests).
**Public interface:** the four view registrations (`backlink`, `outgoing-link`, `tag`, `outline` — type ids fixed, they're in the default layout). All data from `app.metadataCache` (+ `getUnlinkedMentions` from W3a; if it lands late, ship linked mentions first). Tag click → `app.commands.execute('global-search:open-with-query')` fallback `revealSidebarView('search')`.
**Verify:** open `Welcome.md` → backlinks lists ≥3 sources with snippet context; Link action on an unlinked mention writes `[[Welcome to Fable|...]]` correctly (aliased form); outgoing shows resolved+unresolved split; tags pane counts match `cache.getAllTags` incl. nested tree (`fable/…`, `inbox/…`); outline follows active note + scroll-on-click (needs W3b eState — stub scroll acceptable pre-W6).

## W5d — canvas

**Owned:** `app/src/features/canvas/**` (`index.ts` STUB, `canvas-format.ts` DONE — extend only compatibly, + `canvas-view.tsx`, `board.ts`, `cards.tsx`, `edges.tsx`, `canvas.css`, tests).
**Public interface:** view `canvas` (id fixed — workspace routes `.canvas` files to it); command `canvas:new-file` (id fixed). Use `parseCanvas`/`serializeCanvas` ONLY (round-trip law).
**Spec:** digest-ui §7 (interactions table, edges w/ side anchors + default arrowheads, 6 preset colors → `--canvas-color-N`, groups move contents, dbl-click text card, text-card markdown via `app.renderer`).
**Verify:** `Fable Board.canvas` renders 5 nodes/2 edges exactly (positions, colors, labels, group contains cards); move a card, reload → JSON diff shows ONLY x/y changed (+ unknown-field test in `core.test.ts` keeps passing); create-new-canvas produces `Untitled.canvas` valid in real Obsidian.

## W5e — settings + theming UI

**Owned:** `app/src/features/settings-ui/**` (`index.ts` STUB → + `settings-modal.tsx`, `tabs/*.tsx`, `theme-loader.ts`, `snippets.ts`, `settings.css`, tests). Also sanctioned to extend `applyAppearanceToDom` — via a registered extension hook you request from W3a/integrator, NOT by editing core directly.
**Public interface:** command `app:open-settings` (id fixed); modal via `app.workspace.openModal`; every control reads/writes `app.settings.*` slices only. Hotkeys tab HOSTS W5f's editor component: import `features/commands/hotkeys-tab` (coordinate the export name with W5f — sanctioned cross-import).
**Verify:** toggle readable-line-length/line-numbers → editor reacts live; accent picker recolors interactive elements incl. tags; scheme system/light/dark switch + OS-pref tracking; snippet on/off order respected (`data-fable-snippet` styles stack); `appearance.json` round-trips a foreign file's unknown keys.

## W5f — command palette + quick switcher + hotkeys

**Owned:** `app/src/features/commands/**` (`index.ts` STUB, `hotkeys.ts` parse/format-DONE + manager-STUB, + `palette.tsx`, `quick-switcher.tsx`, `keymap.ts`, `hotkeys-tab.tsx`, `modals.css`, tests).
**Public interface:** commands `command-palette:open` (Mod+P) and `switcher:open` (Mod+O) — ids/hotkeys fixed; `createKeymapManager(app): KeymapManager` (shape frozen in `hotkeys.ts`) attached at boot (integrator adds the attach call when you land — request it in your report); `hotkeys-tab.tsx` exported for W5e.
**Spec:** digest-ui §5 (fuzzy via `core/fuzzy.ts` ONLY; recents on empty; palette pinned commands via `command-palette.json`; switcher name+alias w/ curved-arrow alias rows, Enter/Shift+Enter create semantics, Mod+Enter new tab, excluded-files down-ranked).
**Verify:** Mod+P → type `tglf` finds "Toggle left sidebar", Enter runs it; Mod+O → `wel` opens Welcome, `home` (alias) opens Welcome, `Zettelkasten`+Enter creates note; rebind a hotkey in the tab → `hotkeys.json` written, old binding dead, conflict flagged; inputs don't leak (typing in editor doesn't trigger single-key hotkeys).

## W5g — core-plugin extras (daily notes, templates, bookmarks, page preview)

**Owned:** `app/src/features/extras/**` (`index.ts` STUB → + `daily-notes.ts`, `templates.ts`, `bookmarks-view.tsx`, `bookmarks-store.ts`, `page-preview.tsx`, `extras.css`, tests).
**Public interface:** view `bookmarks` (id fixed — in default left sidebar); commands `daily-notes:goto-today` (+`:goto-previous`, `:goto-next`), `templates:insert`, `bookmarks:add`. Config files `daily-notes.json`, `templates.json`, `bookmarks.json` via `app.config` (observed schemas in file comments; read-tolerant).
**Spec:** digest-ecosystem §1.2 rows 10/12/15/8. Date formatting: implement a tiny `formatDate(fmt, date)` supporting the digest tokens (YYYY/MM/DD/HH/mm/ss) in YOUR module — do NOT add moment/dayjs. Page preview renders via `app.renderer` into a positioned popover (hover internal links; Mod-hover per setting); honor `settings.isCorePluginEnabled(id)` before registering.
**Verify:** goto-today creates `Daily Notes/2026-07-13.md`-style note once and only once (re-run opens, never re-templates); `{{date:YYYY-MM-DD}}` substitution; bookmark a file + a search, reload → `bookmarks.json` round-trips incl. groups; hover preview over `[[Getting Started]]` shows rendered content.

---

## W6 — integration + QA (integrator agent). LANDED (2026-07-12)

**Contract changes for downstream waves (W7/W8/W9):**
- **`core/types.ts` `App` — ADDITIVE.** Added `onUnload(cb): void` (register a teardown callback) and `dispose(): void` (run them). The integrator calls `dispose()` on the outgoing App at a vault switch; `createApp` registers `vault.dispose()`, `app-init` registers `workspace.dispose()`. Fixes the W4-deferred switch-time listener leak (FSA poll timer + WorkspaceService store subscription). Features that set up global side effects SHOULD register cleanup via `app.onUnload(...)`.
- **`core/types.ts` `WorkspaceAPI` — ADDITIVE.** Added `onFileMenu(cb: FileMenuCallback): () => void` + the `WorkspaceMenuBuilder`/`WorkspaceMenuItemBuilder` builder types. A feature contributes items to the file-explorer context menu without importing W3c internals: `app.workspace.onFileMenu((menu, file, source) => menu.addItem(i => i.setTitle(..).setIcon(..).onClick(..)))`. Wired proof: W5g bookmarks contributes a "Bookmark…" item. `WorkspaceService.buildFileMenuItems(file, source)` is the chrome-side collector (not public). **`onEditorMenu` was DEFERRED** — the editor (W3b) may not import the workspace menu system (import-direction rule), so there is no fire-site yet; enabling it needs a public `app.workspace.showContextMenu()` or an editor-emitted event routed through the workspace.
- **Default layout — ADDITIVE.** `tree-ops.ts createDefaultLayout()` right sidebar is now `[backlink, outgoing-link, outline, tag]` (W5c request: `outgoing-link` opens in the sidebar, not the main area). Only affects fresh vaults; a persisted `workspace.json` is honored as-is.
- **Surgical in-module fixes (documented):** `editor/cm/live-preview.ts` — empty-range Mark-decoration guards in `handleWikilink`/`handleMarkdownLink`/`styledContainer` (typing `[[` for autocomplete, or `[](url)`, crashed LP with "Mark decorations may not be empty"). `editor/reading/reading-view.tsx` + `markdown-view.tsx` — Reading view now scrolls precisely to a heading `eState.line` (W4-deferred). `features/extras/index.ts` — bookmarks `onFileMenu` contributor. `demo-vault/.obsidian/daily-notes.json` — added so the sample daily note is recognized.
- No new/bumped deps. Bundle: main `index` **438 KB gz** (≤ 500 budget); graph (15.6 KB gz) + katex (77.6 KB gz) stay lazy.

---

## W6/W7/W8 notes

- **W6 QA fixtures:** `app/demo-vault/` + a REAL Obsidian vault opened via FSA/desktop adapter; LP-vs-Reading diff over Guide notes; foreign-file round-trip suite (workspace/appearance/graph/canvas with injected unknown keys).
- **W7 packaging (owned: `app/src-tauri/**`, `src/platform/**`, tauri npm deps + `tauri:*` scripts via integrator):** contracts pre-written in `src-tauri/src/lib.rs` + `core/vault/tauri-adapter.ts`; add icons, flip `bundle.active`, verify Cargo versions, artifacts → `website/downloads/`.
- **W8 website:** the in-memory demo (`src/demo/demo-vault-data.ts` + `MemoryVaultAdapter`) is designed to embed in the marketing site's live demo; coordinate a `dist` export with the integrator.
