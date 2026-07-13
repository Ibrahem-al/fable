# W5c — Knowledge-navigation panes (backlinks / outgoing / tags / outline)

**Status:** complete. 0 tsc errors in owned files · 16/16 vitest green · full `vite build` green · browser-verified on the demo vault (screenshot: `.build/w5c-panes.png`).

**Owner surface:** `app/src/features/panes/**` only. No edits to core/types.ts, integrator files, or any sibling module. No new deps. No `npm install`.

## Owned files

| File | Role |
|---|---|
| `index.ts` | Registers the 4 views (`backlink`, `outgoing-link`, `tag`, `outline`) + 4 reach-the-pane commands; imports `panes.css`. |
| `derive.ts` | PURE, unit-tested transforms: `buildTagTree`, `buildOutline`, `makeMentionLink`, `wrapMention`, `snippetForPos`, `neighborLines`, `allTagIds`. |
| `common.tsx` | Shared hooks (`useActiveFile`, `useCacheTick`, `useCollapse`) + presentational parts (`PaneScaffold`, `PopMenu`, `FilterInput`, `ResultGroupList`, snippet/section chrome) + group model (`SourceGroup`/`GroupHit`, `sortSourceGroups`, `groupsToResult`). |
| `backlinks-view.tsx` | Backlinks pane. |
| `outgoing-view.tsx` | Outgoing links pane. |
| `tags-view.tsx` | Tags pane. |
| `outline-view.tsx` | Outline pane. |
| `panes.css` | All styles; consumes only `styles/tokens.css` vars. |
| `__tests__/derive.test.ts` | 16 unit tests (tag-tree, outline, mention-link, wrap-edit, snippet). |

## Implemented (per MODULES.md §W5c + digest-core §3.8/§9, digest-ui §1.9)

**Backlinks pane** — follows the active note (resilient to sidebar focus, see note below).
- **Linked mentions** via `metadataCache.getBacklinksForFile`, grouped by source file, each hit a context snippet with the matched span highlighted; click → opens the source at the mention (`openFile` + `eState.match`). Frontmatter-origin backlinks (no source line) fall back to the original link text.
- **Unlinked mentions** via `metadataCache.getUnlinkedMentions` (excluded files omitted upstream), scanned **lazily** only while the section is expanded (perf). Each mention has a **Link** action that wraps the raw occurrence through `vault.process` — canonical `[[Note]]` when the text equals the basename, aliased `[[Note|display]]` otherwise (digest §3.2). Verified live: it rewrote `…drive Live Preview` → `…drive [[Live Preview]]` in `Fable Kickoff.md`.
- Controls: **collapse-all**, **show more context** (adds surrounding lines), **search-within-results** filter, **sort menu** (name A→Z/Z→A, modified new/old). Sections collapse independently; a file appearing in both sections gets distinct collapse keys.

**Outgoing links pane** — inverse of backlinks for the active note.
- **Links**: resolved internal links/embeds/frontmatter-links grouped by target with context; click → `openLinkText` (so `#heading`/`^block` subpaths jump, and code-block links are already excluded by the OFM scanner upstream).
- **Unresolved links**: ghost targets rendered muted; click → create + open. Verified on Welcome.md: 11 link occurrences → 10 resolved files + 1 unresolved (`Roadmap 2027`).

**Tags pane** — vault-wide, from `metadataCache.getAllTags`.
- Hierarchical `/`-nested tree with per-node counts rolled up to parents (verified `#fable`=14 → guide 9/build 3/demo 1/meta 1), first-seen casing preserved, sort by frequency/name, collapse-all + per-node collapse, search-within-tags filter (keeps ancestors of matches). Click → `tag:` search (hand-off note below).

**Outline pane** — heading tree of the active note from cache headings, nested by level (non-monotonic jumps parent correctly), collapse + heading filter. Click → scrolls the note's editor to the heading via the W3b/W4 `eState.line` mechanism, targeting the open markdown leaf and patching its `eState` so the current view/mode is preserved (no disruptive re-open).

All four: registered right-sidebar view defs with icons, live updates on `metadataCache` `changed`/`resolved`/`removed` + `vault` `modify` (coalesced via rAF), empty states, and StrictMode-safe `on(...)=>unsubscribe` teardown.

## Deferred (with why)

- **Backlinks-in-document embedded section** + `Backlinks: Toggle backlinks in document` command — not in MODULES.md §W5c scope and requires editor/reading-view integration (W3b surface). Registered the reveal commands (`backlink:open`, `outgoing-link:open`, `tag:open`, `outline:open`) instead.
- **Outgoing "Unlinked mentions" sub-section** (other notes' names appearing as raw text in the active note) — digest lists it as secondary; my mandate specifies only the resolved+unresolved Links split, which is done. No public API computes the reverse scan; would be an O(vault) per-active-note scan. Noted as a possible W6 add.
- **Outline auto-highlight of the current scroll section** — the frozen editor interfaces expose no scroll-position/cursor signal to read. Deferred to W6 (needs a W3b scroll event or `EditorContext` cursor getter).
- **"Show more context" neighbor lines** are ±1 line (not the unbounded expansion Obsidian offers) — pragmatic; recomputes are cheap.

## Integrator / sibling requests

1. **Add `outgoing-link` to the default right sidebar** (W3c `workspace/tree-ops.ts` `createDefaultLayout`). The default right group currently has only `backlink`/`outline`/`tag`; `outgoing-link` is registered but not in the layout, so its command opens it in the **main** area as a fallback. One-line addition to the right `tabsNode([...])` fixes placement. Not blocking.
2. **W5a search — consume the tag-search query.** Tag click seeds `state.query` (e.g. `tag:#fable/guide`) onto the `search` view leaf via `setLeafState`, then dispatches `global-search:open-with-query` (documented in MODULES §W5c), falling back to `revealSidebarView('search')` when the command isn't registered yet. **Ask:** W5a's `search-view.tsx` should initialize its input from `props.state.query` and re-run when it changes — that makes the hand-off work end-to-end without any shared-file edit. (No `App`/command-arg change requested; the state channel is sufficient.)
3. **No `core/types.ts` changes required.** `getUnlinkedMentions` and `resolvedLinks`/`unresolvedLinks` were already callable through `app.metadataCache`.

## Contract note (spec vs MODULES verify wording)

The MODULES §W5c verify line reads *"Link action … writes `[[Welcome to Fable|…]]` (aliased form)"*. Real Obsidian and digest-core §3.2 mandate **canonical target + alias display** (`[[<basename>|<alias>]]`), so for Welcome.md (basename `Welcome`) an alias mention produces `[[Welcome|Welcome to Fable]]`, not an alias-as-target. I implemented the spec-faithful, interop-safe form and locked it in `derive.test.ts`. (In the demo, the natural unlinked mentions are the basename `Live Preview`, which correctly yields the plain `[[Live Preview]]`.)

## Verification

- **Unit:** `npx vitest run src/features/panes` → 16/16. Covers tag-tree nesting/rollup/case-fold/sort, outline nesting incl. non-monotonic levels, `makeMentionLink` plain vs aliased, offset-safe `wrapMention` (incl. stale-offset relocation + refuse-when-gone), snippet split/truncation, neighbor lines.
- **Types/build:** `tsc --noEmit` → 0 errors in `features/panes`; `vite build` green.
- **Browser (Playwright, demo vault):** Welcome.md → Backlinks 4 linked sources with snippet context; Live Preview.md → linked + 3 unlinked mentions, **Link** action wrote a wikilink through the vault; Tags nested tree with rolled-up counts; Outline heading tree (survives sidebar-tab remount — see below); Outgoing 10 resolved + 1 unresolved. Screenshot: `.build/w5c-panes.png`.

**Implementation note (remount resilience):** clicking a right-sidebar tab calls `setActiveLeaf(sidebarLeaf)`, nulling `getActiveFile()` and unmounting the other panes. `useActiveFile` therefore (a) ignores transient nulls while any note/canvas leaf is open, and (b) caches the last file at module scope so a pane recovers it on remount. Verified: the Outline pane shows the correct note even when `getActiveFile()===null`.

**Unowned issues observed (not mine):** transient tsc errors in `features/settings-ui/tabs/hotkeys-tab.tsx` (W5e/W5f, mid-edit during this wave); global `vite build` chunk-size warning (pre-existing, app-wide).
