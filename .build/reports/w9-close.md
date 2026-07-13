# W9 — Close (fix wave + rebuild + claim restoration)

**Agent:** W9 CLOSER · **Date:** 2026-07-12
**Input:** `.build/qa/acceptance-findings.md` (SHIP-WITH-NOTES: 0 P0 · 3 P1 · 4 P2).
**Result:** All 3 P1 and 3 of 4 P2 findings fixed at root; `tsc` 0 errors; **454/454 vitest** (was 434); `vite build` clean; three P1 acceptance repros browser-replayed on the live app with 0 console errors; the P0 checkbox fix + byte-conservative write-back proven intact; all shipped artifacts rebuilt from the fixed code (version stays **1.0.0**); the softened Properties claims restored. Only **QC-8** (foreign-`.canvas` reindent) and cosmetic **P2-4** (a non-defect) remain deferred.

---

## Per-item root cause / fix / test / evidence

### P1-1 — "Unlinked mentions" pane permanently empty  ✅ fixed
- **Root cause (event timing, adapter-specific).** `cache.getUnlinkedMentions` and the pane are both correct — verified by reproducing the acceptance scenario three ways (node unit test, live web app via `window.app`, and the exact "Deep Work" dynamic scenario) — **all return the right mentions.** The break is in `backlinks-view.tsx`: the unlinked-scan effect was keyed on `tick` (`[app, file, tick, showUnlinked]`), so it **cancels and restarts its async O(vault) scan on every metadata-cache event.** On the desktop (tauri) adapter, the native file watcher echoes the app's own writes back as a burst of `modify`/`create` vault events, and because a tauri `readTextFile` genuinely yields to macrotasks, that burst interleaves *inside* the scan and cancels it before it can commit — leaving the section permanently at its initial `[]`. The web/memory adapter has no watcher and reads resolve on microtasks, so the scan always finishes in one chunk (why W5c's module QA and every repro pass).
- **Proof of mechanism (browser).** With `cachedRead` monkey-patched to yield a macrotask per file (tauri-like) and continuous churn: the old cancel-on-tick design committed **0** times over 2 s; the fix (initial compute not cancelled by tick) committed the full result and held it.
- **Fix.** Split the effect: the **initial** scan is keyed only on `[app, file, showUnlinked]` (never torn down by a tick, so it always commits), and a **separate debounced** effect (`[…, tick]`, 250 ms trailing) does live refresh so bursts coalesce instead of starving. `app/src/features/panes/backlinks-view.tsx`.
- **Test.** `core/__tests__/cache.test.ts` +1: the acceptance "Deep Work" repro — a raw-text mention surfaces for `Deep Work.md`, and the Link action rewrites exactly that occurrence to `[[Deep Work]]` (canonical), body byte-identical.
- **Evidence.** `.build/qa/w9-closed-p1-1-unlinked.png`. Live: opening `Deep Work.md` → Unlinked mentions shows **1**, snippet "Deep Work", **Link** action wrote `Also planning more [[Deep Work]] this week.` (other lines intact); still populated under 2.5 s of tauri-like churn.

### P1-2 — Properties display-only (not editable typed fields)  ✅ fixed (+ P2-1)
- **Root cause.** `lp-widgets.ts FrontmatterWidget` rendered `<span>` values from the (lagging) metadata cache with no inputs; clicking fell through to the raw editor (the Ctrl+A foot-gun) and there was no add/delete/command.
- **Fix.** Rewrote `FrontmatterWidget` to an Obsidian-style **editable typed-row editor**, rendered from the **live** frontmatter source (`this.source`, not the cache):
  - Type-aware isolated inputs — text / number / date / **boolean checkbox** / comma-separated list; `ignoreEvent()` + `stopPropagation` keep every click/keystroke inside the widget (the foot-gun is gone — Ctrl+A selects the input's text only).
  - **+ Add property** inline row (key + value), per-row **delete** (×). Enter/blur commit, Esc cancels.
  - Write-back is a single CM6 change over the frontmatter range only, via a new **write-conservative** YAML helper (`editor/cm/frontmatter-edit.ts`, backed by `yaml`'s Document/CST): only the touched key's line changes, **key order + unknown keys + comments preserved**, note body never touched.
  - Palette command **"Add file property"** (`editor/commands/commands.ts`) creates the frontmatter block if missing and opens the add-row.
  - **P2-1 fixed for free:** because the widget renders from the live doc, a typed/pasted `---` block shows its properties immediately (no reopen).
- **Test.** `editor/__tests__/frontmatter-edit.test.ts` (13): type inference; `setProp` changes only the edited line (byte-diff), booleans, block-style lists, appended new key, quoting, empty block; `deleteProp` keeps order/comments; empty-map collapse; `frontmatterBlockRange` fence-to-fence excludes the body.
- **Evidence.** `.build/qa/w9-closed-p1-2-properties.png`. Live: 9 typed rows on `Tags and Properties.md`; editing `year`→1978 changed only that line (body identical); `favorite` checkbox → `favorite: false`; add `status: active` then delete → body identical; "Add file property" on a bare note created `---…---`, opened a focused key input, committed `priority: high`.

### P1-3 — Safe raw HTML escaped, not rendered  ✅ fixed (reading view)
- **Root cause.** The reading renderer ran markdown-it with `html: false`, so all HTML was escaped to literal text.
- **Fix.** Flip to `html: true` and add a strict allowlist sanitizer (`editor/reading/sanitize-html.ts`). The rendered HTML string is parsed in an **inert `DOMParser` document** (scripts never run, images never load there), sanitized, then adopted into the live view — so `<img onerror>` / `<script>` can never fire even for an instant. Allowlist honors formatting tags (b/i/em/strong/u/s/sub/sup/mark/br/hr/div/span/p/a/img/table family/details/summary/kbd/code…); strips `script`/`iframe`/`object`/`embed`/`form`/inputs (except inert checkboxes)/`svg`; drops all `on*` handlers, `javascript:`/`vbscript:`/`data:text/html`/`data:image/svg+xml` URLs, and `style` `url()`/`expression()`/`@import`/`behavior`. The app's own post-render `<img>`/`<iframe>` (embeds, PDF) are added *after* this pass, so they are unaffected — and the P0 task checkboxes (`input[type=checkbox][data-line]`) pass through intact.
- **Scope.** Reading view (and any renderer consumer — callout/embed content in Live Preview). Standalone inline raw HTML in the Live-Preview *source* stays raw (LP has no HTML widget seam); noted, low-impact.
- **Test.** `editor/__tests__/sanitize-html.test.ts` (6) locks the URL-scheme + inline-style predicates (no DOM/jsdom dep permitted). Full DOM tree-walk + XSS inertness verified authoritatively in the real browser.
- **Evidence.** `.build/qa/w9-closed-p1-3-safe-html.png`. Live torture render: `window.__xss*` all 0 (script/img-onerror/js-href/svg-onload never executed); script/iframe/form/svg stripped, img `onerror` removed, `javascript:` href removed; `<b>`, `<span style="color:red">`, `<sub>`, `<sup>`, `<mark>`, `<kbd>`, `<div align>`, `<br>`, `<hr>`, `<details>/<summary>`, `https` link, and the full `<table>` all render.

### P2-2 — Rename discoverability  ✅ fixed
- **Fix.** Centralized the explorer's proven safe rename into `workspace/rename.ts` (`renameFile`: extension re-add, case-insensitive collision with case-only self-rename allowed per QF-2, `vault.rename` → link update + pane retarget per QF-4). Reused by three surfaces now: the file-explorer inline rename (refactored to the helper), the **editable inline note title** (`markdown-view.tsx` `InlineTitle`, click-to-edit in both Editing and Reading), and a **"Rename file" palette command** (`workspace/commands.ts`) that opens the active note's inline-title editor (fallback: reveal in explorer).
- **Evidence.** Live: `workspace:rename-file` opened a focused title input; renaming `RenameTarget`→`Renamed Note` moved the file, retargeted the active tab, and rewrote the backlink in `Linker.md` to `[[Renamed Note]]`.

### P2-3 — Sidebar tab aria-label flicker  ✅ fixed
- **Fix.** `sidebar.tsx` — added a stable `aria-label={def?.displayName ?? leaf.state.type}` to the tab button; `leaf.state.type` is always defined, so the accessible name never resolves to `null` while the view def loads.

### Deferred
- **QC-8** (foreign `.canvas` reindented on first edit) — structurally deferred by W6 (byte-conservative canvas writer regresses 4 clone-identity tests); premise UNVERIFIED. Unchanged.
- **P2-4** — not a defect (scroll-reveal animation mid-transition in full-page screenshots); no action, logged by the acceptance tester to pre-empt re-filing.

---

## Verification matrix

| Check | Result |
|---|---|
| `tsc --noEmit` | **0 errors** |
| `vitest run` | **454/454** (31 files; +20: cache +1, frontmatter-edit 13, sanitize-html 6) |
| `vite build` | clean (main `index-D5W1T7dH.js`, **443.94 kB gz**) |
| P1-1 replay | Unlinked shows the mention; Link writes `[[Deep Work]]`; holds under churn |
| P1-2 replay | typed rows edit/add/delete; write-conservative; foot-gun gone |
| P1-3 replay | XSS inert (all vectors 0); safe tags render |
| P2-2 replay | inline-title + palette rename; links update; tab retargets |
| **P0 QC-3 checkbox (regression)** | frontmatter note, Reading view: click line-11 box → **only line 11** `[ ]`→`[x]` — survives the sanitizer + widget rewrite |
| Byte-conservative write-back | property edit + Link action + rename all touch only intended bytes |
| Console errors | **0** across every replay |

---

## Rebuild — artifacts (version 1.0.0)

Fresh `vite build` (fixed bundle **`index-D5W1T7dH.js`**, 443.94 kB gz; pre-fix `index-Dc69Ouic.js` fully gone from every shipped surface) → `website/demo/` (65 assets, maps stripped) + web zip; `npm run tauri:build` with `CARGO_TARGET_DIR=%LOCALAPPDATA%\fable-cargo-target` + vcvars64 (release in 7m 20s, exit 0) → NSIS + portable. READMEs carried verbatim from W7. `SHA256SUMS.txt` + `versions.json` regenerated; recomputed hashes match both.

| Artifact | Before (W8c) | After (W9) | SHA-256 (new) |
|---|---|---|---|
| `Fable-1.0.0-x64-setup.exe` | 3,661,383 B | **3,662,476 B** (3.49 MB) | `21ea8be97791a4886f09b669404d3249c35586fa3a7421cee8d89bf8dc9c988e` |
| `Fable-1.0.0-x64-portable.zip` | 4,385,911 B | **4,389,932 B** (4.19 MB) | `b98cb7823018001e9fc24da587e14bc909e0b9018077f269c33ce767d1525735` |
| `fable-web-1.0.0.zip` | 1,430,888 B | **1,434,160 B** | `1c3e2144e639e8e9b948a696739a260df07d6f4b77d5ad86696eb342b38562b1` |

- **downloads.html** updated: portable size 4.18 → **4.19 MB** (installer stays 3.49 MB); all three hash rows replaced. Verified in-browser: page hashes == `SHA256SUMS.txt` == `versions.json`; all three artifact links serve HTTP 200 with byte-exact sizes.
- **Published demo** (`/demo/`) loads `index-D5W1T7dH.js`, boots the demo vault, **0 console errors**.
- **Docs search index** (`docs/search-index.json`) synced with the restored properties page (heading + summary), JSON valid, 23 entries.

## Desktop sanity check (installed binary = fixed build)

- Silent install (`/S`) exit **0** → `%LOCALAPPDATA%\Fable\` footprint **10.24 MB**; installed `fable.exe` is the fresh 19:11 build (10,662,400 B).
- Driven **black-box** over the WebView2 CDP port (dependency-free Node driver, real key events + DOM assertions — `window.app` is dev-only):
  - Ctrl+O → typed "Tags and Properties" → Enter (note opened);
  - Ctrl+P → typed "Add file property" → **palette top hit is the new command** (pre-fix build: `propert` → 0 commands) → Enter → **Properties widget rendered with 10 typed rows and the add-row open**;
  - `favorite` row is a real `input[type=checkbox]` (pre-fix: literal text `true`); click → **false**, click → **true** — the round-trip proves the YAML write-back lives in the shipped binary in both directions.
- Screenshot: `.build/qa/w9-closed-desktop-properties.png` (typed rows + checkbox + "+ Add property" + Backlinks pane with the Unlinked-mentions section). App closed after verification.

**Note for the deploy agent:** `.playwright-mcp/` at the repo root is Playwright-MCP session debris (console logs/snapshots from several QA sessions) — gitignore it; all report-referenced evidence lives under `.build/`.

## Website claims restored

Restored **only** the claims the truth auditor softened that my fixes made true again; left every still-absent feature corrected (Mermaid, workspaces, pop-out windows, MathJax, unique-note creator, canvas convert-to-file, "Properties view" pane, Properties hotkeys, "Toggle backlinks in document" — all stay corrected).

- **`docs/properties.html`** — `#editor` restored to **"The Properties editor"**: structured editor of typed rows, click-to-edit typed inputs, **interactive checkbox**, **+ Add property** / delete, write-straight-to-YAML preserving order/comments, the **Add file property** command; lead → "edits them as a structured panel of typed fields"; Checkbox type cell → "An interactive checkbox in the editor"; TOC + meta updated. Anchor `#editor` unchanged (no broken links).
- **`index.html`** — Properties card → **"Edit frontmatter as typed fields, written straight back to YAML, and searchable by name and value."**
- **Already accurate after the fixes (verified, left in place):** `index.html` "Linked and unlinked mentions, ready to convert" (P1-1); `docs/backlinks-outgoing.html` unlinked-mention superpower + **Link** action (P1-1); `docs/advanced-syntax.html` "unsafe content … is stripped; ordinary formatting tags are honored" (P1-3).

## Files touched (W9)

- **App source:** `features/panes/backlinks-view.tsx`; `editor/cm/{lp-widgets.ts, frontmatter-edit.ts (new)}`; `editor/reading/{renderer.ts, sanitize-html.ts (new)}`; `editor/commands/commands.ts`; `editor/markdown-view.tsx`; `workspace/{rename.ts (new), commands.ts, components/{file-explorer.tsx, sidebar.tsx}}`; `editor/editor.css`.
- **Tests (new/updated):** `core/__tests__/cache.test.ts` (+1), `editor/__tests__/frontmatter-edit.test.ts` (new, 13), `editor/__tests__/sanitize-html.test.ts` (new, 6).
- **Website:** `index.html`, `downloads.html`, `docs/properties.html`, `docs/search-index.json`.
- **Artifacts:** `website/downloads/{Fable-1.0.0-x64-setup.exe, Fable-1.0.0-x64-portable.zip, fable-web-1.0.0.zip, SHA256SUMS.txt, versions.json}`, `website/demo/**` (all rebuilt from the fixed code).
- **Evidence:** `.build/qa/w9-closed-p1-1-unlinked.png`, `w9-closed-p1-2-properties.png`, `w9-closed-p1-3-safe-html.png`, `w9-closed-desktop-properties.png`; this report.
- **Not touched:** other agents' reports, `app/src-tauri/**` config, `serve.json`, QC-8 canvas writer. No git operations, no new dependencies.
