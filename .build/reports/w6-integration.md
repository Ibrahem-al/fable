# W6 — Integration + QA — report

**Agent:** W6 (integrator) · **Date:** 2026-07-12
**Result:** The seven W5 modules are consolidated into one coherent, fully-green product. `tsc` **0 errors**, `vitest` **365/365** (26 files), `vite build` **clean** (main **438 KB gz**, under budget), and a single continuous browser smoke exercised **every** feature surface with **zero console errors** (after fixing the one crash found). Ready for adversarial QA.

---

## 1. Mandate items — status

### 1. Keymap attach — exactly once ✅
W5f self-attaches the KeymapManager from its own `registerCommandsModule` (with a `detachKeymap?.()` guard that releases the prior app's window listener on a vault-switch re-init). `app-init.ts` has **no** duplicate attach — W5e's boot-attach request was stale. **Verified in-browser:** one synthetic `Ctrl+P` fires the palette command **exactly once** (`defaultPrevented=true`, no browser print dialog); a rebind of `workspace:toggle-left-sidebar` → `Mod+Shift+9` dispatched globally and **toggled the sidebar exactly once** (no double-fire). No boot change needed.

### 2. Cross-module requests
| Request (owner) | Status | How |
|---|---|---|
| Add `outgoing-link` to the default right sidebar (W5c) | ✅ applied | `tree-ops.ts createDefaultLayout` → `[backlink, outgoing-link, outline, tag]`. Verified live: outgoing pane opens in the sidebar (10 resolved + 1 unresolved on Welcome). Regression test added. |
| `onFileMenu`/`onEditorMenu` menu contract (W5g) | ✅ `onFileMenu` wired + proven · ⏸ `onEditorMenu` deferred | Added `WorkspaceAPI.onFileMenu` + `WorkspaceMenuBuilder` builder types (ADDITIVE). File-explorer collects contributed items via `WorkspaceService.buildFileMenuItems`. **Proof:** W5g bookmarks contributes a "Bookmark…" item — verified: right-click Welcome.md → "Bookmark…" appears → click writes `bookmarks.json` + reveals the view. `onEditorMenu` deferred: the editor (W3b) may not import the workspace menu system (import-direction rule); no fire-site exists. |
| 2 residual tsc errors in W5e/W5f files (W5b) | ✅ already resolved | W5e/W5f fixed the `createKeymapManager` import mismatch during their wave; `tsc --noEmit` is 0 errors project-wide. |

### 3. W4 deferred items
| Item | Status | Detail |
|---|---|---|
| App/vault dispose lifecycle (switch-time leak) | ✅ fixed + verified | Added `App.onUnload`/`App.dispose` (ADDITIVE), `VaultImpl.dispose()` (stops the FSA poll timer), `WorkspaceService.dispose()` (releases its module-store subscription). `main.tsx` calls `currentApp.dispose()` before rebuilding on a switch. **Verified:** across a switch, `dispose()` ran once and the **old WorkspaceService no longer reacts to the shared store** (leak counter = 0), a fresh App/WS was built, 0 errors. |
| Cross-reload layout restore (persistent handle) | ✅ mechanism verified; ⚠️ FSA-reload is a platform limit | `restoreLayout()` reconstructs a persisted `workspace.json` exactly — verified by injecting a distinctive split (markdown + graph leaves, active leaf, collapsed sidebar, **unknown top-level key preserved**) and restoring it. This is the exact cross-reload path for any persistent adapter (FSA/Tauri). The memory demo resets on reload by design; true seamless FSA-reload is blocked by the browser dropping readwrite permission to "prompt" (not our code). |
| Reading-view precise scroll | ✅ implemented (heading/line) | `ReadingSurface` gained an `onAfterRender` hook; `markdown-view.tsx` maps `eState.line` → the Nth cache heading → the Nth rendered heading and scrolls it into view. **Verified:** clicking the "Quotes" outline entry on a Reading-mode note scrolled it from 1540px → 353px (visible, near top); before, no scroll happened. Match-based (search-snippet) targets still lack a text-offset→DOM map — documented below. |

### 4. Whole-project reconciliation ✅
`tsc --noEmit` 0 errors · `vitest run` 365/365 · `vite build` clean · no `.tmp-dist*` dirs · bundle within budget (§4).

### 5–6. Browser smoke + fixes ✅
One continuous Playwright session over the demo vault (§3). Found + fixed one crash (§2). 11 screenshots `.build/w6-smoke-01..11-*.png`.

### 7. No deps added, no git. MODULES.md updated (ADDITIVE markers). ✅

---

## 2. Bugs found + fixed (root cause)

1. **Live Preview crashes the instant you type `[[`** (owner W3b `cm/live-preview.ts`; found in smoke, **P0 had it shipped**). Typing `[[` to trigger wikilink autocomplete produced `[[]]`, whose inner display text is empty, so `handleWikilink` called `Decoration.mark(...).range(displayStart, innerTo)` with `displayStart === innerTo` — CodeMirror throws *"Mark decorations may not be empty"*, crashing the LP ViewPlugin on every keystroke. **Root cause = missing empty-range guard.** *Fix (surgical):* guard every Mark/hide range in `handleWikilink`, and the identical latent bug in `handleMarkdownLink` (`[](url)` empty label) and `styledContainer`. Locked with `editor/__tests__/live-preview.test.ts` (7 cases: `[[]]`, `[[|]]`, `[[x|]]`, `[](url)`, mixed). Re-verified in-browser: `[[Li` shows 8 fuzzy note matches, 0 errors.
2. **Vault-switch listener leak** (W4-deferred; §1.3). Root cause: the module-level workspace store outlives a switch, so each new `WorkspaceService` added a subscription that was never released → the dead service kept writing `workspace.json` to the replaced adapter; the FSA adapter's ~2 s poll timer also kept running. Fixed via the dispose lifecycle.
3. **Demo daily-note inconsistency** (fixture; low). The demo shipped `Daily Notes/2026-07-12.md` but no `daily-notes.json`, so the plugin (default = root folder) created a root `2026-07-12.md` and ignored the sample. *Fix:* added `demo-vault/.obsidian/daily-notes.json` (`folder: "Daily Notes"`). Verified: goto-today now opens the sample, no duplicate (idempotent, never re-templates).

No other bugs surfaced. Everything else worked as its W5 report claimed.

---

## 3. Verification matrix (browser smoke, demo vault, dev server :5175)

| Surface | Result |
|---|---|
| Boot (StrictMode) | ✅ Fable Demo, 11 notes, Welcome active, right sidebar `[backlink, outgoing-link, outline, tag]`, 58 commands, 0 errors |
| Keymap: attach-once / global dispatch / no double-fire | ✅ one Ctrl+P → 1 fire, prevents print; rebind → Mod+Shift+9 toggled sidebar once |
| LP edit + save-through | ✅ typed text persisted via 400 ms debounce (1151→1153) |
| LP reveal-on-cursor | ✅ clicking H1 revealed `# Welcome to Fable` on that line only |
| Wikilink autocomplete | ✅ `[[Li` → 8 fuzzy matches (**was the crash; now fixed**) |
| Search operators | ✅ `tag:#fable/guide` → 8 files |
| Tag-pane → search hand-off (W5a↔W5c) | ✅ click `#meeting` → search seeded `tag:#meeting`, 1 file |
| Backlinks / outgoing / outline | ✅ Welcome backlinks (Kickoff, Getting Started, snippets); outgoing 12 resolved + unresolved; outline heading tree |
| Reading-view precise scroll (W4 deferred) | ✅ outline "Quotes" click scrolled reading view 1540→353px |
| Graph global + node click | ✅ lazy chunk loaded, canvas rendered, node click opened a note |
| Graph local (W5b center-on-active) | ✅ `graph:open-local` centered on Fable Kickoff via `state.file` |
| Canvas move + byte-conservative save | ✅ drag changed **exactly 2 lines** (`x`,`y`); other 72 lines byte-identical, trailing `\n` preserved |
| Settings: scheme flip / accent | ✅ dark→light live (`theme-light`), accent → `--accent-h` 254→131 |
| Settings: CSS snippet toggle | ✅ Reload snippets → enable → `<style data-fable-snippet>` injected + var applied; disable removes it |
| Settings: hotkey rebind | ✅ `hotkeys.json` written `{modifiers:[Mod,Shift],key:9}`, live dispatch, palette chip updated |
| Palette / switcher create-on-Enter | ✅ palette fuzzy `tglf`→Toggle left sidebar; switcher `W6 Smoke Note`+Enter created & opened it |
| Daily note | ✅ goto-today opens existing (no dup); goto-next creates tomorrow once |
| Template insert | ✅ enable plugin → command registers live → chooser → `{{title}}`/`{{date}}` substituted at cursor |
| Bookmark via onFileMenu (proof) | ✅ file-explorer right-click → "Bookmark…" → `bookmarks.json` + view |
| Hover preview | ✅ hover internal link → popover renders target note |
| Vault switch + dispose | ✅ dispose once, fresh App/WS, old service inert, 0 errors |
| Layout write + restore path | ✅ split serialized; `restoreLayout` reconstructs split + active + collapsed + unknown key |
| Reload | ✅ clean boot to default (memory reset by design) |
| Whole project | `tsc` 0 · `vitest` 365/365 · `build` clean · main 438 KB gz |

---

## 4. Bundle budget

`index` (main) **1,298 KB / 438.27 KB gz** — under the 500 KB gz budget. Lazy: `graph-view` 45 KB / 15.56 KB gz, `katex` 261 KB / 77.61 KB gz. The 900 KB minified warning is the pre-existing CM6 + markdown-it note, not a regression.

---

## 5. Remaining known issues (ranked for the QA wave)

1. **[Low] `onEditorMenu` has no fire-site.** Features can't add editor context-menu items (bookmark-this-heading, etc.). Blocked by the import-direction rule (editor cannot import the workspace menu). To enable: add a public `app.workspace.showContextMenu(x,y,items)` or have the editor emit a DOM event the workspace catches. Registration API intentionally omitted to avoid a dead method.
2. **[Low] Reading-view scroll is heading/line-only.** Search-snippet clicks that land in Reading view (`eState.match`, an offset range) consume-then-clear without a precise scroll — needs a text-offset→rendered-DOM map. Live Preview scrolls match ranges precisely today. Heading targets (outline, subpath links) now scroll in Reading view.
3. **[Low, platform] Seamless FSA cross-reload restore.** A page reload drops an FSA handle's readwrite permission to "prompt", so the seamless reopen falls back to the demo; the user must re-grant via "Reopen last vault". The restore *mechanism* is verified and works for any adapter that keeps permission (Tauri desktop, W7). Not a code bug.
4. **[Low, pre-existing] Deleting the open file leaves a stale empty leaf** (W4-noted; Obsidian repoints/closes it). Not re-triaged this wave.
5. **[Low] Graph content-filter operators degrade** (`content:`/`line:`/`task*:`) to a name/path match — `buildGraphData` is sync while `runSearch` is async (W5b deferred). The sanctioned `@/features/search/query` import is the path to a future async pass.
6. **[Info] Heading-index alignment for Reading scroll** assumes OFM and markdown-it agree on heading count/order (they do for normal notes; exotic edge cases degrade to no-scroll, never crash).
7. **[Info] Memory demo resets file content + layout on reload** — by design; not applicable to on-disk vaults.

---

## 6. Files changed (integrator seams + surgical in-module fixes)

Core: `core/types.ts`, `core/app.ts`, `core/vault/vault.ts`. Workspace: `workspace/index.ts`, `workspace/tree-ops.ts`, `workspace/components/file-explorer.tsx`, `workspace/__tests__/tree-ops.test.ts`. Boot: `app-init.ts`, `main.tsx`. Editor (surgical, documented): `editor/cm/live-preview.ts`, `editor/reading/reading-view.tsx`, `editor/markdown-view.tsx`, `editor/__tests__/live-preview.test.ts`. Feature (proof): `features/extras/index.ts`. Fixture: `demo-vault/.obsidian/daily-notes.json`. Docs: `.build/MODULES.md`.
