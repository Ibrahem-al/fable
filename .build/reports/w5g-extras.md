# W5g — Core-plugin extras (daily notes · templates · bookmarks · page preview)

**Owner:** builder W5g · **Status:** complete, verified. All owned files typecheck clean (0 tsc errors in `features/extras`) and the vitest suite is green (34/34).

Scope: `app/src/features/extras/**` only. No shared/core/integrator files touched. No deps added.

---

## Implemented

### Files (all under `app/src/features/extras/`)
- `index.ts` — module entry + a registration manager (`ExtrasSurfaces`) that registers/unregisters each plugin's surfaces **based on `settings.isCorePluginEnabled(id)`**, and re-evaluates live on the `core-plugins` settings-change event (Obsidian semantics: disabling removes commands, re-enabling restores them). The W3c default ribbon's `daily` + `bookmarks` actions light up automatically because the ribbon only shows an action whose command is currently registered.
- `date-format.ts` — hand-rolled Moment/Obsidian token formatter (**no moment/dayjs**): `YYYY YY MMMM MMM MM M Do DD D dddd ddd dd d HH H hh h mm m ss s A a` + `[literal]` bracket escaping + slash passthrough for subfolder-nesting formats. Plus `parseDate` (inverse for numeric tokens → daily-note prev/next) and `addDays`.
- `templates.ts` — `applyTemplateVariables` (`{{title}}`, `{{date}}`, `{{time}}`, `{{date:FMT}}`/`{{time:FMT}}`; unknown vars left untouched; case-insensitive; whitespace-tolerant), settings loader (`templates.json`), template-file listing.
- `template-chooser.tsx` — switcher-style fuzzy modal over the templates folder (via `app.workspace.openModal` + `core/fuzzy`); inserts the substituted template at the cursor through the frozen `EditorContext.insertAtCursor`. Graceful "open a note to insert" state when no editor.
- `daily-notes.ts` — `openOrCreateDailyNote` (opens if exists — **never re-templates**; else creates from template with variables substituted, ensuring the folder), an in-flight guard so a double-invoke templates once, `dailyNotePath` (`/` in format nests subfolders), and `referenceDate`/`gotoOffsetDailyNote` for prev/next (steps from the active daily note's parsed date, else today).
- `bookmarks-store.ts` — framework-free store over `bookmarks.json`. Tolerant read; **preserves unknown top-level AND per-item keys** across a round-trip. Add file/folder/search/heading/block/url, groups + nesting, toggle/find (case-insensitive), rename, reorder, move-to-group. Per-app registry (WeakMap, switch-safe).
- `bookmarks-view.tsx` — `bookmarks` sidebar view (default left-sidebar leaf). Renders files/searches/headings/blocks/urls + collapsible groups with nested items; click-to-open per type; self-contained right-click menu (open/rename/move up-down/move-to-group/remove); header star (bookmark current file) + new-group. Live via store `change` + workspace `file-open`.
- `page-preview.tsx` — one delegated document hover handler catching `.internal-link[data-href]` (identical in Reading view, Live Preview, panes, backlinks). Renders the target via **`app.renderer`** into a viewport-clamped popover; heading/block links excerpt to the fragment; **cycle-safe** (links inside a popover never spawn nested previews); Mod-hover in the editor (`.cm-editor`) / plain hover elsewhere, plus optional `requireModifierEverywhere` from `page-preview.json`; Ctrl/Cmd-hover trigger; dismiss on mouse-out (grace to enter the popover), Esc, scroll; single install torn down + re-installed across vault switches.
- `extras.css` — tokens-only styling for the popover, bookmarks rows/menu, and suggest modal.
- `__tests__/` — 34 tests: date tokens (weekday/ordinal/12h/brackets/subfolder) + inverse parse; template substitution (+ format overrides, unknown-var preservation); bookmarks round-trip (unknown-key preservation, groups, nesting, reorder, toggle); daily-note path building.

### Commands / views / config
- Commands: `daily-notes:goto-today` · `daily-notes:goto-previous` · `daily-notes:goto-next` · `templates:insert` (+ `templates:insert-date`, `templates:insert-time`) · `bookmarks:open` · `bookmarks:add`.
- View: `bookmarks`.
- Config (all read-tolerant, unknown keys preserved): `daily-notes.json`, `templates.json`, `bookmarks.json`, `page-preview.json`.
- Enablement at boot matches `DEFAULT_CORE_PLUGINS`: daily-notes / bookmarks / page-preview **on**; templates **off** (Obsidian default) — enabling it in settings registers `templates:insert` live.

---

## Deferred (and why)
- **Bookmark drag-and-drop reorder** → used context-menu Move up/down + Move-to-group instead. Per the mandate ("drag to reorder if the shared DnD primitives exist — else buttons"), no shared DnD primitive is exposed to features; the shell's DnD is inline HTML5 in W3c files I can't import. Buttons/menu are robust; DnD can be added if a shared primitive lands.
- **Right-click "bookmark this heading/block / bookmark this file" from the editor & file-explorer** → needs a menu-registration contract that doesn't exist yet (see request #2). Store + view fully support these types; today they're creatable via the store API and the bookmarks header star. `bookmarks:add` covers the active file.
- **Page-preview per-source on/off toggles** → spec labels are UNVERIFIED; implemented the require-modifier behavior instead (the documented, load-bearing part).

---

## Integrator / sibling requests
1. **BLOCKING (not mine) — app won't boot or `vite build`:** `src/features/settings-ui/tabs/hotkeys-tab.tsx` imports `createKeymapManager` from `@/features/commands/hotkeys`, but that symbol is exported from `@/features/commands/keymap` (confirmed: `keymap.ts` + `commands/index.ts` export it, `hotkeys.ts` does not). Browser-native ESM rejects the missing named export, aborting the whole module graph (`main.tsx` never runs). Fix = W5e re-point the import to `@/features/commands/keymap`, or W5f re-export it from `hotkeys.ts`. This is the sole reason `npx vite build` fails (all 2119 modules, mine included, transform fine).
2. **Menu-registration contract (feature request):** to fully honor the W5g mandate's "file-explorer context-menu integration through the registered menu contract", the workspace needs a public hook (e.g. `app.workspace.onFileMenu((menu, file) => …)` / `onEditorMenu`). Features cannot import `workspace/components/menu`. Until then, bookmarking uses `bookmarks:add` + the view's star button.
3. **Search-query passing:** bookmarked searches call best-effort `setLeafState(searchLeaf, { query })` + `revealSidebarView('search')` + `execute('global-search:open-with-query')`. Please have W5a's search view read `state.query` (also relevant to W5c tag clicks) so a saved search runs on open.
4. **Optional demo polish:** add a `Templates/` note + set `templates: true` in the demo vault's `core-plugins.json` so "Insert template" demonstrates out-of-the-box (templates is off by default per Obsidian).

---

## Verification
- **tsc:** 0 errors in all `features/extras` files. (Whole-project tsc otherwise green except the two unowned `settings-ui/tabs/hotkeys-tab.tsx` errors from request #1.)
- **vitest:** 34/34 passing.
- **`npx vite build --outDir .tmp-dist-w5g --emptyOutDir`:** all 2119 modules transform (mine included); final bundle fails only on request #1's unowned missing export.
- **Browser (`.build/w5g-extras.png`):** booted the full app in-browser against the real core/workspace/editor (via a repo-touching-free harness that skips only the broken `settings-ui` module). Screenshot shows the **Bookmarks view** rendering a titled file bookmark, a plain file, a **search bookmark**, and a **group with a nested file**; the **daily-notes + bookmarks ribbon actions** (driven by my registered commands); and Welcome.md rendered with internal links (page-preview targets). Also directly executed my modules through the live Vite/ESM pipeline: `formatDate('YYYY-MM-DD ddd') → "2026-07-12 Sun"`, template substitution, and bookmark creation all correct.
- **Environment caveat:** a scripted click-through via normal `npm run dev` was impractical because (a) the request-#1 boot bug and (b) six parallel siblings share one browser with a shared Vite file-watcher, causing constant HMR reloads + tab-stealing. Worked around without touching any repo files. Once request #1 lands, all surfaces run under the standard boot.
