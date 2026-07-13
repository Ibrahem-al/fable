# Fable — Architecture

**Author:** W2 architect (Fable 5) · **Date:** 2026-07-12
**Status:** APPROVED — the scaffold in `app/` implements this design and verifies green (`npm install` / `npx tsc --noEmit` / `npm run build` / `npm test`, plus a live browser smoke: shell renders the in-memory demo vault with zero console errors; see `.build/scaffold-screenshot.png`).
**Companion:** `.build/MODULES.md` (module ownership + interfaces). Requirements live in the three digests; this file decides HOW.

---

## 1. Stack decisions

| Concern | Decision (pinned) | Alternatives considered → why rejected |
|---|---|---|
| **Desktop shell** | **Tauri 2** (config-only scaffold in `app/src-tauri/`; W7 compiles/packages) | **Electron**: lowest-friction, but ~85–120 MB installers, ~150–300 MB extra RSS from bundled Chromium, 1.5–3 s cold starts — performance is Fable's headline differentiator vs Obsidian-on-Electron, so shipping Electron forfeits the story. Kept as documented fallback if Tauri packaging bites in W7. **PWA-only**: no FS watching, no OS trash, weak file associations. Tauri numbers: ~8–12 MB installer, WebView2 is shared OS infrastructure (~100–200 MB lower app-attributed memory), sub-second window paint. Environment probe confirms the full toolchain exists (Rust 1.94.1, MSVC 17.14 w/ C++ workload, WebView2 150.0.4078.65). Risk contained because of the web-first rule below. |
| **Web-first core** | Everything runs via `npm run dev` (Vite, browser). ALL storage goes through `VaultAdapter` with 3 impls: `memory` (DONE — demo vault + future website demo), `fsa` (browser File System Access, stub w/ contract), `desktop` (Tauri, stub w/ contract) | Desktop-first: couples 12 builders to a native toolchain and makes QA/browser-automation harder. Web-first means the fleet never needs Rust; only W7 does. |
| **UI framework** | **React 19.2.7** + **zustand 5.0.14** | **SolidJS** (smaller/faster): weaker ecosystem, reactivity footguns (destructured props) across a 12-agent fleet. **Svelte 5**: runes still the least-documented major model. **Vanilla TS** (what Obsidian does): most faithful + fastest, but hand-rolled DOM management by parallel agents = inconsistency and integration hell. React is the boring-reliable pick: every builder writes it correctly, and the perf-critical surfaces (editor, graph) are NOT React — CM6 owns its DOM, graph renders to `<canvas>`. React is chrome-only. react+react-dom ≈ 52 KB gz of the 353 KB gz total — acceptable. zustand because stores work outside components (services mutate, views subscribe via selectors) with ~1 KB overhead; Redux is ceremony, MobX magic, Context alone re-renders too broadly. |
| **Editor engine** | **CodeMirror 6** (`@codemirror/state` 6.7.1, `view` 6.43.6, `language` 6.12.4, `commands` 6.10.4, `autocomplete` 6.20.3, `search` 6.7.1, `lang-markdown` 6.5.0; `@lezer/markdown` 1.7.1, `highlight` 1.2.3, `common` 1.5.2) | Evaluated per mandate — **accepted, no reservations**. Obsidian itself is CM6; its decoration system (`Decoration.replace/mark/line/widget` + `ViewPlugin` + `visibleRanges`) is the ONLY proven path to reveal-on-cursor Live Preview (§5). Incremental lezer parsing keeps keystrokes O(viewport). **Monaco**: no inline widget/replace decoration model, ~5× heavier, wrong tool (IDE not prose). **ProseMirror/Tiptap**: rich-text document model; we need a *source-of-truth text buffer* with rendered overlays — inverting that breaks OFM byte-fidelity. **contenteditable-from-scratch**: the trap the digest warns about. |
| **Markdown parsing** | **Three fit-for-purpose parsers** (mirrors Obsidian): (1) editor grammar = lezer-markdown + custom OFM extensions; (2) Reading view = **markdown-it 14.3.0** + our OFM plugins; (3) metadata cache = custom single-pass scanner (`core/metadata/ofm-scan.ts`, working) | **One parser for everything**: lezer trees are editor-optimized (no HTML serializer); markdown-it has no incremental mode (unusable for keystrokes); remark/unified is heavier + slower than markdown-it and its AST buys nothing here. The cache scanner must be offset-exact and ~µs/line over 10k files — a full AST is waste. Divergence risk is real and handled by shared conformance fixtures (demo vault + `ofm-scan` tests) — see Risks. |
| **Search** | **Custom query engine** (no index library): parser → AST → planner (cache-index operators narrow candidates first) → streaming content scan over `vault.cachedRead` | **MiniSearch/FlexSearch/Lunr**: prebuilt inverted indexes cannot express `line:()/block:()/section:()/task*:`/property brackets/regex — Obsidian's grammar is structural, not bag-of-words. 10k notes ≈ 20–30 MB text: a planned linear scan with early-out + warm content cache hits budget (§7) without index maintenance complexity. |
| **Graph rendering** | **d3-force 3.0.0** + custom **Canvas 2D** renderer (DPR-scaled) | **PixiJS/WebGL**: what Obsidian uses; more fps headroom but a heavyweight dep + shader surface for marginal gain at our 2k-node target; upgrade path stays open behind `graph-data.ts`. **SVG**: DOM-node-per-edge dies ≈ 500 nodes. **sigma.js/graphology**: extra graph model that duplicates our metadata cache. d3-force is the boring standard (11 KB) and deterministic to test. |
| **State management** | Core = plain TS classes + typed `Emitter` (mirrors Obsidian's `vault.on(...)` shape); UI = zustand (workspace layout, modals) + `useSyncExternalStore` bridges | Putting vault/cache in React state: renders driven by 10k-file churn. Event emitter keeps core framework-free (Node-testable — the vitest suite runs in `environment: node`). |
| **Styling / tokens** | Plain CSS custom properties; `.theme-dark`/`.theme-light` on `<body>`; token categories mirror Obsidian's six documented groups (`src/styles/tokens.css`); accent as `--accent-h/s/l` HSL components | **Tailwind**: fights the required *external* token contract (user themes/snippets override OUR variable names — they must be Obsidian's names). **CSS-in-JS**: runtime cost + alien to the theme-compat story. **Sass**: build step for no gain, custom properties must survive to runtime anyway. |
| **Build tooling** | **Vite 7.3.6** + `@vitejs/plugin-react-swc` 4.3.1, **TypeScript 5.9.3 strict**, **vitest 3.2.7**, npm (only manager installed) | Webpack/rspack: slower/no benefit. pnpm/bun: not installed; zero-setup wins for a fleet. `tsc --noEmit` is part of `npm run build` so type errors fail builds. |
| **Other pinned deps** | `yaml` 2.9.0 (frontmatter, YAML 1.2 + JSON-frontmatter normalization), `lucide-react` 1.24.0 (Obsidian's icon set — an interface fact: callout `--callout-icon` takes Lucide IDs), `katex` 0.16.47 (math, **lazy-chunk only**, P1), `d3-force` 3.0.0, `markdown-it` 14.3.0 | MathJax (Obsidian's choice): 3–10× slower typesetting and ~1 MB+; KaTeX covers the P1 math surface. Mermaid: P2, NOT installed — add only when its owner ships it, as a lazy chunk. |

**Version policy:** every dependency is pinned EXACTLY in `app/package.json` (verified against the registry on 2026-07-12). Builders MUST NOT add or bump dependencies — request via integrator.

---

## 2. System design

### 2.1 Module diagram (arrows = allowed import direction)

```
                    ┌────────────────────────────────────────────────┐
                    │  src/core  (framework-free TS; NO react/DOM*)  │
                    │  types.ts events paths fuzzy json registry app │
                    │  vault/{memory,fsa,tauri}-adapter  vault.ts    │
                    │  metadata/{ofm-scan,frontmatter,cache,link-res}│
                    │  settings/{config-store,settings-store}        │
                    └───────▲───────────────▲───────────────▲────────┘
                            │               │               │
             ┌──────────────┴───┐   ┌───────┴────────┐   ┌──┴──────────────┐
             │ src/editor (W3b) │   │ src/workspace   │   │ src/ui (shared) │
             │ CM6, live-preview│   │ (W3c) shell,    │   │ app-context,    │
             │ reading renderer │   │ layout, persist │   │ icon, stub-view │
             └──────────▲───────┘   └───────▲─────────┘   └──▲──────────────┘
                        │  (public API only)│                │
             ┌──────────┴───────────────────┴────────────────┴──────┐
             │                src/features/* (W5a–W5g)              │
             │ search graph panes canvas settings-ui commands extras│
             └──────────────────────────────────────────────────────┘
                                      ▲
        src/main.tsx + src/app-init.ts (INTEGRATOR — composition root)
        src/platform + src-tauri (W7 — desktop shell, additive)
```

\* exceptions: `core/types.ts` imports React **types** only; `core/settings/settings-store.ts` touches DOM in one function (`applyAppearanceToDom`) guarded for non-DOM environments.

**Hard rules** (MODULES.md §0 restates): core imports nothing app-level; editor/workspace import core (+`ui/`); features import core + `ui/` + the PUBLIC surfaces `app.workspace`/`app.renderer` (never each other's internals — the one sanctioned cross-feature import is W5b/graph → W5a `features/search/query.ts` for filter queries). Modules ship behavior by REGISTERING into `app.views` / `app.commands` from their own files; only the integrator edits `app-init.ts`.

### 2.2 Data flow (FS → UI)

```
 external edit / app op
        │
  VaultAdapter.watch ──batched AdapterEvents──▶ Vault (idempotent apply)
        │                                         │ emits create/modify/delete/rename/tree-changed
        │                                         ▼
        │                                  MetadataCache
        │                    parse (ofm-scan+yaml) → per-file CachedMetadata
        │                    diff → inverted indexes (backlinks/tags/aliases/
        │                    names) → re-resolve affected links
        │                                         │ emits changed(file), resolved
        ▼                                         ▼
   content cache                    views subscribe: file-explorer (tree-changed),
 (mtime-keyed text)                 backlinks/tags/outline (changed/resolved),
                                    search re-run, graph rebuild, status bar
```

Two invariants: (1) **files are truth** — every index is disposable and rebuilt from disk; (2) **event-driven only** — nothing polls the vault except an FSA-adapter fallback watcher (no native events there).

App-initiated ops apply state directly AND tolerate the watcher echo (idempotent upserts keyed by path+mtime+size) — this is load-bearing for real FS adapters where echoes arrive late. Paths: vault-relative, `/`-separated, case-PRESERVING storage with case-INSENSITIVE resolution (Windows vaults). Dot-segment paths (`.obsidian/`, `.trash/`) never enter the visible tree.

### 2.3 Boot sequence (`src/app-init.ts` — integrator-owned)

`createApp(adapter)` → `settings.load()` → `applyAppearanceToDom` → W3c service assigned to `app.workspace` → all `register*(app)` calls → `vault.load()` → `metadataCache.initialize()` → `workspace.restoreLayout()` → React render. `app.workspace`/`app.renderer` are typed non-null and guaranteed assigned before first render.

---

## 3. Metadata cache design (implemented working-minimal; W3a hardens)

Per file: `CachedMetadata` = links, embeds, tags, headings, blocks, sections, listItems (+task char), frontmatter (+position), frontmatterLinks — all with `Pos {start,end: {line,col,offset}}` offsets (Obsidian-compatible shape, powering `line:/block:/section:` search and backlink snippets).

**Indexes** (in `MetadataCacheImpl`):
- `entries: Map<lowerPath, {file, meta, resolvedDests[], unresolvedTargets[], aliases[], tags[]}>` — per-entry contribution lists make removal O(own links), no global rescans.
- `resolvedLinks` / `unresolvedLinks` (`Record<src, Record<dest|target, count>>` — Obsidian's exact shape).
- `backlinkIndex: Map<lowerDest, Map<src, LinkCache[]>>` — inverted incrementally.
- `basenameIndex` (md), `nameIndex` (all files), `aliasIndex` — resolution + quick switcher.
- `unresolvedByTarget: Map<lowerTarget, Set<src>>` — when a file/alias appears, only waiting sources re-resolve.
- `tagIndex: Map<lowerTag, {display: firstSeenCasing, files: Map<path,count>}>` — case-fold match, first-seen display (spec §5.3); `getFilesWithTag` is hierarchy-inclusive.

**Update flow:** vault event → `parseAndStore` (cachedRead + scan) → remove old contributions → add new → `resolveEntryLinks` → coalesced `resolved` emit (microtask). Rename = drop old entry + re-index + re-resolve inbound sources + waiters. **Resolution order** (`getFirstLinkpathDest`): vault-absolute path (± `.md`) → relative to source folder → exact filename anywhere (required for non-md) → md basename → alias; ambiguity = lexicographically-smallest path (documented approximation; W3a may refine against observed Obsidian behavior).

**Scale plan (W3a):** initial index = chunked parallel scan (64-file batches, `await` between chunks to keep first paint responsive); target 10k notes < 3 s cold. P1: persist entries to IndexedDB keyed `(path, mtime, size)` → warm start < 500 ms re-validating stats only. Edited-file reparse runs on modify events (already debounced by the editor's 400 ms save), never per keystroke.

---

## 4. OFM parsing strategy

- **`core/metadata/ofm-scan.ts` (cache truth):** single pass, line-based, fence-aware. Already enforces the trap rules: heading requires space after `#`; `#tag` char classes + at-least-one-non-numeric; wikilink alias/`\|`/subpath splitting; internal-vs-external markdown links (scheme test + `%20` decode); block ids; task chars. W3a hardens: inline-code/comment skipping, setext headings, list nesting parents, section fidelity.
- **Editor grammar (W3b):** `@codemirror/lang-markdown` with `base: markdownLanguage` (GFM: tables/task lists/strikethrough/autolinks) + custom lezer extensions per `editor/cm/ofm-language.ts` TODO list (wikilink/embed, `==highlight==`, tag, `%%comment%%`, math, block id, frontmatter). Callouts deliberately stay `Blockquote` in the grammar; Live Preview inspects the first line — this is how Obsidian keeps the grammar sane.
- **Reading pipeline (W3b):** markdown-it (`html:false` until a sanitizer allowlist ships; `linkify`; `breaks = !strictLineBreaks`) + OFM plugin set with identical output contracts (internal-link `<a class="internal-link" data-href>`, `is-unresolved`, `<mark>`, tag pills, callout DOM with `data-callout`, checkbox `data-task`).
- **Conformance:** the demo vault (`app/demo-vault/`) is the shared fixture set — every OFM construct appears in it; QA (W6) diffs Live Preview vs Reading rendering over these files.

---

## 5. Live Preview strategy (concrete CM6 terms — W3b's bible)

**Architecture:** one `ViewPlugin` (class) computing a `DecorationSet`, rebuilt in `update()` when `docChanged || selectionSet || viewportChanged`, iterating `syntaxTree(view.state)` via `tree.iterate({from, to})` over `view.visibleRanges` only (+1 viewport margin). A mode `Compartment` swaps the whole extension out for Source mode. Reading view is a different surface entirely (markdown-it render), NOT a CM6 state.

**The reveal rule** (the #1 builder trap per digest-ui §2.1): a construct renders as raw source iff its **reveal unit** intersects any selection range (cursor = empty range; use `RangeSet`/`touchesRange` on `state.selection.ranges`). Reveal unit is **the line** for inline constructs and **the whole block** for block widgets. Never whole-document, never single-character. Decoration kinds:

- `Decoration.replace({})` — hide delimiter tokens (`**`, `==`, `[[`/`]]`, heading `#` marks + trailing space, `%%`).
- `Decoration.mark({class})` — style visible content (`cm-strong`, `cm-em`, `cm-highlight`, `cm-hashtag`, `cm-link`…).
- `Decoration.line({class})` — line-level looks (`HyperMD-header-N`, quote/callout body lines, `HyperMD-codeblock`).
- `Decoration.replace({widget, block?})` — atomic rendered stand-ins (table, math, embeds, callout, checkbox, wikilink pill when link text is decorative).
- `EditorView.atomicRanges` facet fed from the widget ranges so cursor motion skips them cleanly.

**Construct table (reveal unit + strategy):**

| Construct | Hidden syntax when inactive | Widget? | Reveal unit |
|---|---|---|---|
| `**b**` `*i*` `~~s~~` `==h==` `` `c` `` | delimiters replaced, content marked | no | line |
| `# Heading` | `#{n} ` marks replaced; line class sizes it | no | line |
| `[[Note\|Alias]]` | brackets/target/pipe replaced; shows Alias as link mark | click handler via mark, not widget | line |
| `![[img.png\|100]]` | whole range | ImageWidget (`vault.getResourceUrl`, width from pipe) | line containing it |
| `![[Note]]` / `![[Note#H]]` | whole range | EmbedWidget → `app.renderer` (depth cap 5, cycle guard) | block |
| `- [ ] task` | bullet+brackets replaced | CheckboxWidget (custom states via `data-task`; toggle dispatches a doc change) | line |
| `> [!type]±` callout | whole blockquote | CalloutWidget (title/icon/fold; body re-rendered) | block |
| Table | whole block | TableWidget (rendered `<table>`; click puts cursor inside → raw) | block |
| `$x$` / `$$x$$` | range | MathWidget (lazy `import('katex')`) | line / block |
| Fenced code | fence lines get line classes + language flair; body stays editable, syntax-highlighted | copy-button widget only | fence lines reveal on cursor-in-block |
| `%%comment%%` | shown faint in LP (editing view), hidden only in Reading | no | line |
| Frontmatter | rendered Properties UI per `propertiesInDocument` | PropertiesWidget (P1; Source shows raw) | block |

**Performance:** decoration pass budget < 2 ms typical doc (viewport-limited); heavy widget DOM cached by content-hash LRU (~200 entries) with correct `WidgetType.eq`/`updateDOM` — wrong `eq` = DOM thrash on every keystroke (trap #2). Link clicks route `app.workspace.openLinkText(linktext, sourcePath, modifier-matrix opts)`.

**Modes/views plumbing:** markdown leaf `state` = `{file, mode: 'source'|'preview', source: boolean}` — `mode:'preview'` = Reading; `mode:'source', source:false` = Live Preview; `source:true` = raw Source (matches observed workspace.json). `Ctrl/Cmd+E` toggles mode; command `markdown:toggle-source` flips the sub-mode.

---

## 6. Search engine design (W5a)

Pipeline: `parseQuery(text) → QueryNode` (AST fixed in `features/search/query.ts`) → **planner**: partition predicates into cache-resolvable (`tag:` via tagIndex; `file:`/`path:` via name/path lists; `[property]` via frontmatter maps) vs content-scanning (`term/phrase/regex/content:/line:/block:/section:/task*:`) → cache predicates produce the candidate set (or full md list) → content predicates stream `vault.cachedRead(file)` per candidate, structural ops evaluated against `sections`/`listItems` offsets from the cache. Cooperative scheduling: process ~40 files per micro-batch with `await` between (or `requestIdleCallback` when idle), a `generation` counter cancels superseded searches; re-run debounced 150 ms on cache `changed`/`resolved`. Case: fold by default; `matchCase` toggle + per-term `match-case:/ignore-case:` override. Results: per-file `matches: {position: Pos, context}` → grouped UI, snippets, 6 sort orders, "Copy search results", "Explain search term" from the AST. Embedded ```query``` blocks: W5a exposes `renderQueryBlock(app, source, el)`; W3b's renderer calls it.

---

## 7. Workspace / pane model (W3c — working-minimal now)

In-memory model = the FILE model: `WorkspaceLayout {main: SplitNode, left/right: SidebarNode (+width/collapsed), active, lastOpenFiles}` with `split/tabs/leaf` nodes exactly as digest-ui §1.3/1.4 — serialization is near-identity. `direction:'vertical'` = vertical divider = children side-by-side (flex-row); `'horizontal'` = stacked. Persistence: zustand store mutations → debounced 500 ms → `config.mergeSave('workspace', layout)` (mergeSave preserves unknown top-level keys; the tolerant reader in `workspace/persist.ts` coerces bad nodes instead of throwing and keeps unknown node keys alive by mutating parsed objects in place). View instances mount per-leaf through the view registry (`pane-host.tsx`); inactive tabs stay in the tree unmounted, their state in leaf `state` (W3b adds EditorState retention). `openLinkText` resolves through the cache and **creates the note on unresolved click** (already working in the scaffold).

---

## 8. Theming architecture (tokens live; loaders = W5e)

1. `<body>` carries exactly one of `.theme-dark`/`.theme-light` (dark is Fable's default; `system` tracks `prefers-color-scheme` live).
2. `src/styles/tokens.css` (INTEGRATOR-owned) defines the six Obsidian token categories — Foundations / Components / Editor / Plugins / Window (+Publish out of scope) — per mode. Components consume `var(--token)` ONLY; hard-coded colors in module CSS are review-rejectable.
3. Accent = `--accent-h/s/l` components → `--interactive-accent`, `--text-accent`, tag/graph/canvas tints all derive. User accent (hex in `appearance.json`) is converted to HSL and set as inline body properties (`applyAppearanceToDom`, working).
4. Brand: violet-indigo default accent `hsl(254 82% 68%)` (≈ `#897af4`), dark-first near-black `#17171f` with violet tint. Swappable by construction.
5. Cascade contract: defaults (tokens.css) < theme `<style data-fable-theme>` (`.obsidian/themes/<name>/theme.css`) < snippet `<style data-fable-snippet>` in `enabledCssSnippets` order — W5e implements loaders + `cssclasses` note classes; custom callouts via `data-callout` attr + `--callout-color` (R,G,B triple)/`--callout-icon` already tokenized.

## 9. Settings persistence map

| File (in `.obsidian/`) | Slice / owner | Notes |
|---|---|---|
| `app.json` | `settings.app` (core, working) | Only non-default keys written; unknown keys preserved (implemented). |
| `appearance.json` | `settings.appearance` (core working; W5e UI) | Internal `baseColorScheme` ↔ observed `theme`: `"obsidian"`/`"moonstone"`/`"system"`. |
| `core-plugins.json` | `settings.corePlugins` (core, working) | Reads BOTH shapes (legacy array / object map), writes object (implemented + tested). |
| `workspace.json` | W3c (working) | §7. |
| `hotkeys.json` | W5f | Parser/serializer already working in `features/commands/hotkeys.ts`. |
| `graph.json` | W5b | Observed schema typed in `graph-data.ts`; preserve unknown keys. |
| `bookmarks.json`, `daily-notes.json`, `templates.json` | W5g | Observed schemas; read-tolerant. |
| `types.json` | W3a (P1) | Property-type registry (`text/multitext/number/checkbox/date/datetime/tags/aliases`). |
| `snippets/`, `themes/` | W5e | §8. |

All through `ConfigStore` (2-space JSON + newline, `mergeSave` for unknown-key preservation). Rule of thumb: **read tolerantly, write conservatively, never reformat what you don't own.**

## 10. Performance budget (headline goal — regressions are bugs)

| Metric | Target | Notes |
|---|---|---|
| Cold start, desktop (1k-note vault) | < 1.0 s window paint; < 2.0 s vault interactive | Tauri/WebView2; measured at W7 |
| Cold start, web dev (demo vault) | < 1.5 s interactive | currently ~instant |
| Initial index 10k notes / ~30 MB | < 3 s cold; < 500 ms warm (IndexedDB, P1) | chunked scan, §3 |
| Keystroke latency | p95 < 16 ms end-to-end | LP decoration pass < 2 ms; cache reparse OFF the keystroke path (400 ms debounced save) |
| Pane/tab switch | < 50 ms | leaf remount from retained state |
| Search 10k notes | metadata-only < 50 ms; full-content < 700 ms cold / < 200 ms warm | planner + content cache |
| Graph | 60 fps pan/zoom @ 2k nodes; degrade (labels off) > 5k | canvas 2D, DPR-aware |
| Initial JS bundle | < 500 KB gz (currently **353 KB gz**); katex/mermaid/graph split into lazy chunks as they land | build warns at 900 KB min chunk |
| Memory, desktop idle (1k notes) | < 300 MB app-attributed | vs Electron baseline ~450–600 MB |

## 11. Risks & mitigations

| # | Risk | Mitigation |
|---|---|---|
| 1 | **Live Preview complexity** blows W3b's budget | CM6 chosen (proven path); §5 gives per-construct decoration+reveal specs; scaffold ships compiling extension seams (`live-preview.ts`, `ofm-language.ts`); W4 integration checkpoint catches drift early; fallback = ship Source+Reading first, LP constructs incrementally (they're independent). |
| 2 | **Two renderers disagree** (LP vs Reading) | Demo vault = shared fixture corpus; W6 QA diffs surfaces; output contracts (CSS classes/DOM) specified in MODULES §W3b. |
| 3 | **workspace.json / .obsidian schema drift** (only filenames official) | Tolerant readers everywhere (implemented for workspace/canvas/hotkeys/core-plugins); unknown keys preserved; UNVERIFIED digest items flagged in code comments. |
| 4 | **OneDrive/FS watcher churn** (project + user vaults under sync dirs) | Adapter contract mandates batched debounced events; vault applies idempotently keyed by mtime/size; `node_modules` install verified un-bitten (29 s). If OneDrive locking appears in fleet installs: retry once, then exclude `app/node_modules` from sync or symlink to `C:\dev-cache` (environment.md). |
| 5 | **Tauri packaging unknowns land late (W7)** | Web-first means W7 risk is isolated to packaging; adapter contract (incl. one-IPC `list_vault`, notify watcher, trash) pre-written in `tauri-adapter.ts`/`lib.rs`; documented Electron fallback if blocked. |
| 6 | **Search perf on big vaults** | Planner narrows candidates via cache; content cache warm after first run; cancellable generations; budget test in W5a verify note. |
| 7 | **Fleet file conflicts** | Zero-overlap ownership map (MODULES.md), registry self-registration pattern, integrator-only shared files; duplicate view/command registration warns loudly. |
| 8 | **Windows case-insensitivity + path bugs** | All resolution case-insensitive by construction (lower-cased map keys), storage case-preserving; `core/paths.ts` is the only path math allowed. |
| 9 | **Bundle growth as features land** | Lazy chunks mandated for katex/mermaid/canvas/graph heavy paths; CI-ish check: `npm run build` warns at 900 KB/chunk; integrator reviews bundle at W4/W6. |
| 10 | **UNVERIFIED spec details treated as gospel** | Digest UNVERIFIED lists mirrored into code TODOs; when in doubt Grep `OBSIDIAN_SPECIFICATION.md`; never hard-fail on unexpected on-disk shapes. |
