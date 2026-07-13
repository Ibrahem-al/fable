# W9 — Acceptance Findings

**Agent:** W9 (acceptance tester) · **Date:** 2026-07-12
**Posture:** demanding new user with Obsidian experience, no fleet context. Everything was tested against the **installed desktop binary** (`%LOCALAPPDATA%\Fable\fable.exe`, silent-installed from the shipped `website/downloads/Fable-1.0.0-x64-setup.exe`), driven black-box through the WebView2 CDP debug port (real key/mouse events, DOM assertions, on-disk verification). Website tested via a local static server + Playwright. Product code + website were READ-ONLY to me — I file, I do not fix.

**Verdict: SHIP-WITH-NOTES.** No P0 blockers. The core product is genuinely strong and Obsidian-faithful. Three P1 gaps are advertised/spec'd features that under-deliver but do not block core work. Severity key: **P0** blocker · **P1** should-fix · **P2** polish. Every item is marked **NEW** (none appear in `w6-integration.md §5` or `w6-fixes.md` QC/QF lists, which I read first).

**Count:** P0 = 0 · P1 = 3 · P2 = 4. Zero observable console errors/exceptions across the entire ~2-hour session (every scenario asserted `Runtime.exceptionThrown` + console `error` = 0).

---

## P1 — should-fix

### P1-1 (NEW) — "Unlinked mentions" never appear (pane permanently empty)
The Backlinks/Outgoing panes advertise *unlinked mentions* with a per-mention **Link** action. Landing page: "Linked and unlinked mentions, ready to convert." Docs (`backlinks-outgoing.html`): "Unlinked mentions are the quiet superpower here… Fable spots those mentions and offers to connect them. Each unlinked mention has a **Link** action."
- **Repro:** create a note with plain text `Some thoughts about Zettelkasten today.` / `Also planning more Deep Work this week.` / `Ada Lovelace was brilliant.` (no links). Open `Zettelkasten`, `Deep Work`, `Ada Lovelace`.
- **Expected:** each lists the note under **UNLINKED MENTIONS** with a Link action.
- **Actual:** UNLINKED MENTIONS = **0** for all, though the exact names appear verbatim as plain text on disk (`grep "Deep Work"` finds plain hits in `Ideas.md` + `Mention Probe.md`). LINKED mentions work perfectly. The "ready to convert" workflow is impossible; the dedicated UI section renders but is permanently empty.
- **Evidence:** `.build/qa/w9-unlinked-probe.png` (Ada Lovelace: 3 linked, 0 unlinked with plain "Ada Lovelace" on disk).

### P1-2 (NEW) — Properties are display-only; you cannot add/edit them as "typed fields"
The Properties feature is a headline: landing page "Properties — **Edit frontmatter as typed fields**, written straight back to YAML"; docs (`properties.html`) "a **structured editor** of typed rows… so you can **add and edit properties** without worrying about indentation"; and "Checkbox `true`/`false` — **An interactive checkbox in the editor.**"
- **Repro:** open any note with frontmatter; move the cursor to the body so the properties widget renders. Click a value (e.g. `year: 1977`, or the boolean `favorite: true`). Try to type.
- **Expected:** the value becomes an editable field; booleans render as interactive checkboxes; an "add property" affordance exists.
- **Actual:** the widget is **read-only display**. Clicking a value drops focus into the raw CodeMirror editor (not an isolated field); typing does nothing to the property; booleans render as the literal text `true` (not a checkbox); there is **no add-property affordance and no add/edit-property command** (palette `propert` → 0 commands). The only way to change a property is to edit the raw YAML. Source-confirmed: `app/src/editor/cm/lp-widgets.ts` `FrontmatterWidget.toDOM()` builds `<span class="metadata-property-value">` with `textContent = String(value)` — no input, no `contenteditable`, no handler; no editable Properties component exists anywhere in `app/src`.
- **Hazard note:** because clicking a "value" actually focuses the whole editor, a user who clicks a property then presses **Ctrl+A + type** (natural "select the field and retype" muscle memory) selects and **replaces the entire note**. I hit this and destroyed a note body (recoverable — it was a scratch copy). Not data-loss on its own, but the read-only widget masquerading as editable makes it a foot-gun.
- **Note:** property *display* (typed rows in Live Preview with cursor away from frontmatter, and the Reading-view table) works correctly and looks good — this finding is strictly about **editing/adding**.
- **Evidence:** `.build/qa/w9-props-reading.png` (display works), source `lp-widgets.ts:206-229`.

### P1-3 (NEW, niche) — Safe raw HTML is escaped, not rendered (spec + docs say it should be honored)
Spec `OBSIDIAN_SPECIFICATION.md §3.15`: "Inline and block HTML is passed through… safe tags and `style` attributes are generally honored." Docs (`advanced-syntax.html`): "`<div align>`, `<br>`, `<sub>subscript</sub>` and `<sup>superscript</sup>`… **ordinary formatting tags are honored.**"
- **Repro:** open the torture-vault `Raw HTML.md` (`Inline <b>bold</b> and <span style="color:red">red</span>.`) in Reading view.
- **Expected:** bold/colored/sub/sup render as elements; only unsafe content stripped.
- **Actual:** **all** HTML is escaped to literal text (reading-view HTML shows `<p>Inline &lt;b&gt;bold&lt;/b&gt;…`). `<b>`, `<span style>`, `<div>`, `<sub>`, `<sup>`, `<mark>` etc. all display as raw tags. **Security is fine** — the note's `<script>alert('xss')</script>` and `<img onerror>` are neutralized (no execution, 0 console errors) — but the documented "honored formatting tags" behavior is absent, so Obsidian notes that use HTML for formatting show raw tags. Lowest-impact of the three P1s (niche, graceful).
- **Evidence:** render check in transcript (`&lt;b&gt;` in `.markdown-reading-view` innerHTML).

---

## P2 — polish

### P2-1 (NEW) — Live-typed raw frontmatter doesn't refresh the Properties widget until reparse
If you type/paste a `---` frontmatter block into a note, the properties widget shows **"No properties"** (empty) until you reopen the note or the cache reparses. Reopening fixes it. Minor; normal users rarely hand-type YAML. (Distinct from P1-2 — this is a refresh lag, that is the missing editor.)

### P2-2 (NEW) — Rename discoverability: inline title not editable, no palette "Rename" command
Obsidian offers rename three ways (editable inline title, `Rename file` command, explorer right-click). Fable's inline title is display-only and there is no palette rename command; rename works **only** via file-explorer right-click → "Rename…". It works flawlessly once found (see below), but an Obsidian user reaching for the inline title or palette will be briefly stuck.

### P2-3 (NEW) — Sidebar tabs intermittently expose no `aria-label`
The left/right sidebar tab buttons (`.fable-sidebar-tab`) sometimes report `aria-label` and sometimes `null` across renders. Cosmetic/a11y nit observed while automating; does not affect mouse use.

### P2-4 (not a defect, logged to pre-empt re-filing) — full-page landing screenshots show blank bands
A full-page (auto-scroll) screenshot of `index.html` leaves feature/stat sections blank. This is the `data-reveal` scroll animation being captured mid-transition — a **real scrolling user sees all content** (verified: opacity 1, viewport screenshot `.build/qa/w9-landing-features.png` renders fully). No action needed.

---

## What I exercised and PASSED (for balance — the product is strong)

**Arrival / website.** Landing + downloads render cleanly, 0 console errors. All three artifact SHA-256 recomputed and match the page, `SHA256SUMS.txt`, `versions.json`, **and** a recompute of the bytes actually delivered over HTTP (installer `6f96…264b7d`, portable `0375…028477a`, web `e36e…c19b41a`); sizes 3.49/4.18 MB correct; honest macOS/Linux + scope disclaimers.

**Install / first run.** Silent `/S` install exit 0 in 2.2 s → 10.24 MB footprint (fable.exe + uninstall.exe), Add/Remove entry v1.0.0, Start-menu shortcut. Window up in <2 s; demo vault (11 notes) renders; empty-vault state is polished. Uninstaller `/S` exit 0, removes dir + registry entry.

**Knowledge-work session (real on-disk vault, 15 notes built via the UI).**
- Quick-switcher **create-on-Enter** built 12 notes incl. nested folders via typed paths; content byte-correct on disk.
- **Wikilink + alias autocomplete:** `[[Zet`→`[[Zettelkasten]]`; `[[Countess`→`[[Ada Lovelace|Countess Lovelace]]` (alias matched, target kept) — exactly per docs.
- **P0 checkbox (QC-3):** with 6-line frontmatter, toggles in **both Live Preview and Reading** changed exactly the correct source line (11/12/13/14), zero collateral. Fix holds in the shipped binary. Also correct on plain + nested tasks in the torture vault.
- **Search operators** (authoritative match-count verified): `tag:` incl. nested parent match (`tag:#book`→2), `path:`, `[status:active]`, `[rating:>4]`, `[priority]`, regex `/\d{4}-\d{2}-\d{2}/`, `task-done:`, `content:"…"` — all correct.
- **Graph:** all 13 nodes + edges render, hub (`Fable Rollout`) obvious via degree-sizing, full settings panel (filters/groups/forces), **click a node → opens the note**; local graph centers on active note.
- **Canvas:** created a board, 4 cards each referencing a note via wikilink, connected with an edge → valid JSON Canvas on disk (4 nodes + 1 edge); new canvas correctly created in the active note's folder.
- **Rename hub note** (`Fable Rollout`→`Fable Launch Plan`) via explorer: all 6 backlinks rewrote, file renamed on disk, **open tab retargeted** (QF-4 holds).
- **Theme flip → light**, **accent → blue**, **hotkey rebind** (`Bookmark current file`→Ctrl+Shift+B): all persist to `appearance.json` (write-conservative, `moonstone`/accent) and `hotkeys.json` (`{"bookmarks:add":[{"modifiers":["Mod","Shift"],"key":"B"}]}`); the rebound key **fires** (bookmarked Tasks.md).
- **Daily note** (`2026-07-12.md` created + opened); **template** (enabled plugin → Insert template → `{{title}}`/`{{date}}`/`{{time}}` all substituted).

**Obsidian round-trip (44-file torture vault).** Opened with **0 errors**; Unicode paths (`émojis 🎉/深い/もっと深い/日本語ノート`) intact. Spot-checked 10 nasty notes — callouts (47, correct types/icons/collapse), math (24 KaTeX; `$5 and $10` correctly not math), tables (escaped pipes), footnotes (named/inline/chained), BOM (stripped, frontmatter parsed — QC-5 holds), nested tags, unicode tags, all render correctly. Edited checkbox + property (via source) + renamed a linked note (all **5 link forms** rewrote: plain, aliased, heading-anchor, **escaped-pipe-in-table**, URL-encoded markdown link). **Directory diff vs baseline: exactly the 6 intended changes** (`workspace.json`, `Frontmatter Types.md`, `Lists and Tasks.md`, `Rename Source.md`, + rename remove/add) and **39 files byte-identical** — including both canvases and all `.obsidian` config. Fable does not reformat untouched files: the "opens your vault unchanged" promise holds.

**Exit criteria.** Workspace layout **persists across a real process restart** (killed + relaunched fresh, no injection): vault seamlessly reopened, all 4 tabs + active note + light theme + blue accent + a bookmark all restored, 0 errors. No observable console errors anywhere. Uninstaller present and works.

---

## Single best / single worst (fresh-user chair)
- **Best:** the Obsidian round-trip. A gnarly real vault opened with zero errors, rendered its nastiest notes faithfully, and after edits the directory diff showed *only* what I changed — untouched files byte-for-byte identical. That is the whole promise, delivered.
- **Worst:** Properties. The landing page sells "edit frontmatter as typed fields," but the fields are read-only and clicking one silently drops you into the raw editor — the one place the product looks like it does something it doesn't.
