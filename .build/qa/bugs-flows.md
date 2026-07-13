# QA-FLOWS — Real-user-behavior Bug Report

**Agent:** QA-FLOWS (adversarial flows QA) · **Date:** 2026-07-12
**App:** Fable (Obsidian replica), `app/` demo vault, dev server `:5176`
**Oracle:** `.build/digest-ui.md`, `.build/digest-core.md`. **Baseline (not re-filed):** everything in `.build/reports/w6-integration.md` §5 (stale empty leaf on *delete*, graph content-filter degradation, Reading match-scroll gap, FSA reload permission, `onEditorMenu` no fire-site).

**Method:** drove the running app through `window.app` + Playwright (real clicks/keys/drags), inspected what was actually WRITTEN to the in-memory vault, and re-verified every bug from a fresh page reload before filing.

**Environment note:** during this session a sibling agent (QA-COMPAT) was concurrently editing app source (`src/qa-compat/`, `app-init.ts`, `vault-boot.ts`) and cycling dev servers/tabs — the page reset several times. All findings below were re-confirmed on a clean reload of an unmodified feature path; the churned files do not touch the code these bugs live in.

---

## Summary

| ID | Severity | One-line |
|----|----------|----------|
| QF-1 | **P1** | Regex search has no backtracking guard — `/(a+)+$/` over a note with a long repeated run freezes the whole UI for 7–27 s (unbounded; O(2ⁿ)). |
| QF-2 | **P2** | Case-only rename ("welcome" → "Welcome") is silently refused by the file-explorer guard, even though the vault layer supports it. |
| QF-3 | **P1** | Reading-view checkbox inside a callout/blockquote writes back to the WRONG file line (clicking the callout task checks a *different*, top-level task). Shared root cause with QA-COMPAT **QC-3** (frontmatter variant) — distinct trigger. |
| QF-4 | **P1** | Renaming a note that's open leaves its pane orphaned on the dead path: tab keeps the old name, and edits typed into that stale pane are silently discarded (write to a now-nonexistent path). |
| QF-5 | **P2** | Modal scope leak: `Ctrl+P` opens the command palette stacked *over* an open Settings modal, and a single `Esc` then closes BOTH modals at once. |
| QF-6 | **P2** | `$$…$$` display math inside a list item renders (Live Preview) as inline math with leftover literal `$` delimiters. |

**Not filed (verified WORKING / spec-correct):** two panes editing the same note stay in perfect live sync (editors + file); JSON-Canvas round-trip preserves unknown fields at node/edge/top level, tolerates a dangling edge (edge → non-existent node) without crashing, cleans up an edge when its node is deleted, and survives a 55-press undo/redo storm with valid JSON; resize is clamped to 60×40 (no negative sizes); folder rename rewrites path-style + markdown + escaped-pipe links correctly; alias resolution + rename-to-an-alias-name works; the search parser is tolerant of every pathological query thrown at it (`((((`, `"""`, `[status:`, `/[/`, unbalanced groups) without throwing; graph survived flipping all 5 toggles + 7 sliders 6× mid-simulation with zero errors; 800×600 layout has no horizontal overflow; properties have no YAML write-back path so there is no frontmatter round-trip corruption.

---

## QF-1 — Regex search has no catastrophic-backtracking guard (UI freeze / ReDoS)

- **Severity:** P1 (whole-app freeze; unbounded — a slightly longer run hangs the tab indefinitely). Not P0 only because it needs a crafted note + a specific regex.
- **Area:** Search (`features/search/evaluate.ts` `compileRegex`/`matchRegexLeaf`; `runSearch`).
- **Repro (fresh reload, demo vault):**
  1. Create a note whose body contains one long run of a repeated char followed by a non-match, e.g. `"a".repeat(30) + "b"`.
  2. Open Search (or call the same `runSearch` the pane uses) with the regex query `/(a+)+$/`.
  3. The main thread blocks while the engine backtracks.
- **Measured (this session):** n=30 → **27,568 ms** freeze; re-verified fresh at n=28 → **7,223 ms**. Cost doubles per extra char (O(2ⁿ)) → n=35 ≈ 15 min, n≈40 effectively hangs forever. Raw confirmation: the exact regex on `"a".repeat(26)+"b"` = 1,479 ms in-page.
- **Expected (digest-ui §4.3):** regex search is a REQUIRED feature and "the parser is deliberately TOLERANT … so the search box can evaluate live per keystroke." Live per-keystroke evaluation + no time budget/complexity guard = the search box becomes a self-inflicted denial-of-service. `runSearch` yields between files but a single `re.test(content)` on one doc is synchronous and unbounded.
- **Actual:** `compileRegex` does `new RegExp(source, …)` inside a try/catch (syntax only) — there is no step limit, no timeout, no worker. One pathological line freezes the entire renderer.
- **Console:** none (it's a freeze, not a throw).
- **Fix direction:** run search in a Worker, or cap match time / reject known-catastrophic patterns, or bound input length per regex test.

---

## QF-2 — Case-only rename silently refused by the file-explorer guard

- **Severity:** P2 (edge case, no data loss, but a silent no-op that Obsidian supports).
- **Area:** `workspace/components/file-explorer.tsx` `commitRename`.
- **Repro (fresh reload):**
  1. Create `casetest.md` (or use any note).
  2. File explorer → right-click → **Rename…** → type a case-only variant (`CaseTest`) → **Enter**.
  3. Nothing happens — no rename, no error, no toast.
- **Verified:** after the UI rename the stored path was still `casetest.md`. Calling `app.vault.rename(file, 'CaseTest.md')` **directly** immediately produced `CaseTest.md` — proving the vault + memory adapter handle case-only renames fine; the block is purely the UI guard.
- **Root cause:** `commitRename` gates on `newPath !== file.path && !app.vault.getAbstractFileByPath(newPath)`. `getAbstractFileByPath` is case-insensitive (keys are `.toLowerCase()`), so for a case-only change it returns the file itself → `!truthy` = false → the rename is skipped. The same guard also makes *rename-to-an-existing-name* a silent no-op (no "a file with that name already exists" feedback that Obsidian shows).
- **Expected (digest-core §1.7 / §3.6):** renaming a note writes the new name to disk; changing only the case of a filename is a legitimate rename.
- **Fix direction:** compare paths case-sensitively and treat a case-insensitive self-match as "same file" (allow), and surface a message on a real collision.

---

## QF-3 — Reading-view checkbox inside a callout/blockquote writes to the WRONG line

- **Severity:** P1 (wrong-result write to persistent user data — clicking one task silently mutates a different task). Shares a root cause with QA-COMPAT **QC-3** (filed P0, frontmatter-offset trigger). This entry documents a **distinct, frontmatter-free trigger** and a clearer wrong-line mutation.
- **Area:** `editor/reading/renderer.ts` `toggleTaskLine` + `editor/reading/md-plugins.ts` `task_checkbox` `data-line`.
- **Repro (fresh reload, verified twice — clean single click):**
  1. Create a note with exactly:
     ```
     - [ ] OUTSIDE
     
     > [!note] Box
     > - [ ] INSIDE
     ```
  2. Open it, switch to **Reading** view.
  3. Click the checkbox for **"INSIDE"** (the task inside the callout).
- **Actual:** the file changes line 0 to `- [x] OUTSIDE`; the clicked task (`> - [ ] INSIDE`) stays unchecked. i.e. **clicking the callout's checkbox checked a completely different, top-level task.** The rendered `data-line` for the INSIDE checkbox is `"0"` (should be `3`). In notes where the mis-targeted line isn't a task, the click is instead a silent no-op while the DOM checkbox stays visually flipped (matches QC-3's desync observation).
- **Expected (digest-ui §2.4):** "clicking a rendered checkbox toggles `- [ ]` ↔ `- [x]` in both Reading view and Live Preview, writing back to Markdown" — on the *clicked* task's own line.
- **Root cause:** markdown-it's token `map` line numbers for content nested in a blockquote/callout are relative to the block (reset toward 0), not the full file; `toggleTaskLine` treats `data-line` as an absolute file line. (QC-3 is the same class of mismatch caused by frontmatter shifting the offset. Live Preview checkboxes are position-based and correct — so LP and Reading *disagree*.)
- **Console:** none. **Screenshot:** `qf-3-callout-checkbox.png` (INSIDE clicked, OUTSIDE became checked).

---

## QF-4 — Renaming an open note orphans its pane; edits to the stale pane are silently lost

- **Severity:** P1 (silent edit loss on a plausible sequence). Related to but distinct from W6 known-issue #4 (that is about *deleting* leaving a stale empty leaf; this is *renaming* leaving a stale, still-editable pane that eats edits). Shared root cause: leaves don't react to path changes.
- **Area:** `workspace/index.ts` leaf state on `rename`; `editor/markdown-view.tsx` save path (`getFileByPath(filePath)` on the captured old path).
- **Repro (fresh reload, verified twice):**
  1. Open `MyNote.md` in a tab.
  2. Rename it to `RenamedAway.md` (via file explorer or `vault.rename`) while it stays open.
  3. Observe the tab still titled **"MyNote"**, view still showing the content, while the file explorer correctly shows **"RenamedAway.md"**. The active leaf's `state.state.file` is still `MyNote.md` (a path that no longer exists).
  4. Type into that still-open pane.
- **Actual:** the tab never repoints; `state.file` stays on the dead path. Typed text appears in the editor (verified: editor DOM showed the inserted text) but is written **nowhere** — the debounced save calls `app.vault.getFileByPath(oldPath)` which returns `null`, so the edit is silently dropped; the renamed file keeps its pre-rename content and the old path is not resurrected. (Verified earlier with the demo `Welcome.md → Start Here.md`: three open panes all kept "Welcome" titles, and a typed edit persisted to neither file.)
- **Expected (digest-ui §1.5 / §3.7):** each tab tracks its file; renaming a file open in a pane repoints that pane to the new path (Obsidian updates the tab title and keeps editing the same note).
- **Console:** none. **Screenshot:** `qf-4-stale-tab.png` (explorer shows "RenamedAway", tab shows "MyNote").

---

## QF-5 — Modal scope leak: command palette opens over Settings; one Esc closes both

- **Severity:** P2 (polish / focus scoping; no data impact).
- **Area:** command keymap scope vs. modal stack (`features/commands/keymap.ts`, settings modal, palette modal).
- **Repro (fresh reload):**
  1. Open **Settings** (ribbon gear).
  2. Press **Ctrl+P**.
  3. The command palette ("Type a command…") opens **on top of** the still-open Settings modal (screenshot `qf-5-palette-scope.png`).
  4. Press **Esc** once → **both** the palette and the Settings modal close together.
- **Expected (digest-ui §5.2 / §11):** while a modal owns focus, global command hotkeys should be scoped out (Obsidian's Settings modal captures the scope; `Ctrl+P` does nothing there). `Esc` should dismiss only the top-most layer (palette first, then a second `Esc` for Settings).
- **Actual:** global hotkeys still fire under an open modal, and `Esc` isn't captured/stopped by the top modal, so it propagates and tears down the whole stack.
- **Console:** none.

---

## QF-6 — `$$…$$` display math inside a list item renders as inline with stray `$`

- **Severity:** P2 (rendering fidelity; niche construct).
- **Area:** OFM math handling in Live Preview (`editor/cm/*`, `editor/ofm`).
- **Repro:** a list item `   - nested $$\int_0^1 x\,dx$$` in Live Preview renders as: literal `$`, then inline-math `\int_0^1 x\,dx`, then a trailing literal `$` — i.e. one `$` of each `$$` fence is consumed as inline math and the outer `$` leaks as text, instead of a display-math block.
- **Expected (digest-core §2.1):** `$$ … $$` is display/block math; the `$$` delimiters are not rendered as literal characters.
- **Actual:** stray `$` glyphs surround an inline-rendered formula. (Observed in the 522-line torture note; plain-line `$$…$$` and inline `$…$` render fine — the defect is `$$` *inside a list item*.)
- **Console:** none.

---

## Coverage notes (hunt list) & things that held up

- **Editor abuse:** a 522-line note with callouts-in-blockquotes, tables carrying wikilinks + escaped pipes, math-in-lists, a ` ```` `-fenced block containing ` ``` `, footnote↔footnote cycles, and broken `[[`/`[](…)` fragments opened and switched Reading↔Editing with **zero console errors** and byte-identical content on read-back. Rendering quirks found: QF-6 above; nested YAML property shows `[object Object]` (nested mappings are unsupported per spec §4.3 — cosmetic); a wikilink inside a *callout title* stays raw in Reading (niche). None crash.
- **Rename/link storms:** folder rename ✓, rename-to-alias-name ✓, link auto-update across wiki/path/markdown forms ✓. Case-only = QF-2; open-pane orphan = QF-4.
- **Workspace abuse:** two tabs on the same note = perfect live sync (not a bug). Rename-repoint = QF-4.
- **Search/graph/canvas edges:** ReDoS = QF-1. Parser tolerant of unbalanced parens/quotes/brackets ✓. Canvas: dangling edge tolerated ✓, node-delete cleans its edges ✓, undo storm safe ✓, unknown fields preserved at every level ✓, resize clamped ✓, nested groups render ✓.
- **Keyboard/modals:** palette-scope leak = QF-5.
- **Persistence integrity:** JSON-Canvas round-trip preserved node/edge/top-level unknown keys and key order; no double-encoding; files still parse. Properties have no YAML write-back (raw-text only) so no frontmatter round-trip corruption.
- **Resilience:** 800×600 no horizontal overflow; graph toggle/slider storm mid-simulation stable.
