# W9 — Truth Audit — report

**Agent:** W9 (truth auditor) · **Date:** 2026-07-12
**Result:** Inventoried every falsifiable claim on the website + 24 docs pages and verified each against the live app (dev server + Playwright, driving `window.app`), the shipped artifacts (recomputed hashes), and the W6/W7 QA reports. Found the artifacts/numbers/scope claims **all true**, but the docs **over-claimed ~15 features the shipped app does not implement**. All corrected surgically in `website/**` (13 files, ~38 edits). Post-edit: 0 dead anchors, 0 broken links across 17 pages, 0 console errors in both themes, docs search re-verified.

---

## 1. Method

- **Claims inventoried (~190):** artifact sizes/hashes (9), performance/scope numbers (8), version strings, ~35 hotkeys, the 12-operator search grammar + property/regex forms, ~90 feature statements across the docs, syntax examples (callouts/math/footnotes/canvas), and every scope/roadmap/pricing statement.
- **Verification sources:** (a) live app — enumerated the real 58-command registry, registered view types, and core-plugin behavior via `window.app`; drove properties/callouts/math/footnotes/mermaid rendering; (b) artifacts — recomputed SHA-256 of all three downloads; (c) `.build/reports/w6-*.md`, `w7-packaging.md`, `qa/bugs-*.md` for deferred/known items; (d) app source for feature existence.

## 2. Verified TRUE (no change)

- **Downloads:** all three published SHA-256 hashes **match the shipped files byte-for-byte**; sizes (installer 3.49 MB, portable 4.18 MB) and perf (≈11 MB installed, ~0.9 s cold, ~251 MB idle) match `w7-packaging.md`. Version **1.0.0** everywhere.
- **Scope honesty:** the "no sync/publish/marketplace/mobile" block, the "Soon" chips, the FSA "where available" caveat, and $0/free are all accurate and consistent. Roadmap framed as future.
- **Real features confirmed in-app:** search operator table (all 12 operators + `[prop]`/`[prop:v]`/`[prop:<n]`/regex/boolean — exact match), 13 callout types + aliases, KaTeX math, footnotes, wikilink autocomplete (note/heading/`#^`block), unlinked-mention **Link** action, **slash commands** (`/`), templates (`{{title}}/{{date}}/{{time}}/{{date:FMT}}`), daily notes, graph Filters/Groups/Display/Forces + local depth/incoming/outgoing, canvas text/file/link/group cards + typed labeled edges + colors, word count, bookmarks, hotkeys (Ctrl+O/P/E, tabs, splits).

## 3. Corrections made

**P0 — WRONG (feature claimed, absent):**
1. **Properties are read-only, not editable.** The in-note frontmatter panel (LP `FrontmatterWidget` + Reading `PropertiesPanel`) renders key/value rows with no inputs; a checkbox-typed prop shows literal `true`; there is **no properties view/command** and no YAML write-back (confirmed in-app: 9 props rendered, 0 inputs). Fixed: `index.html` bento; `properties.html` (lead, checkbox cell, "The Properties editor" → "Properties in the document" with corrected modes, meta, TOC); `core-plugins.html` (removed "Properties view" roster row); `keyboard-shortcuts.html` (removed the whole Properties shortcuts section).
2. **Mermaid diagrams not implemented** — a ```` ```mermaid ```` block renders as a plain code block (verified: 0 diagram SVG; no `mermaid` anywhere in `app/src`; not in the bundle). Removed the Mermaid section, meta, TOC entry from `advanced-syntax.html` + `search-index.json`.

**P1:**
3. **Math engine is KaTeX, not MathJax** (`advanced-syntax.html`).
4. **Unique note creator (zk-prefixer) not implemented** (enabling it registers no command). Removed from `daily-notes-templates.html` (section/lead/meta/TOC), `core-plugins.html` roster, `search-index.json`.
5. **Workspaces plugin / "Manage workspace layouts" not implemented.** Reframed `panes-tabs-workspaces.html` "Saved workspaces" → "Remembered layout" (per-vault auto-restore *is* real) + roadmap note.
6. **Pop-out windows not implemented** (no window API / tab-menu item). Removed section + tab-menu line + meta + TOC (`panes`).
7. **Stacked tabs ("Stack notes") not implemented.** Removed (`panes`).
8. **Linked views ("Open linked view") not implemented.** Removed section + TOC (`panes`).
9. **Canvas "Convert to file" not implemented.** Removed the clause; corrected note-card editing description (`canvas.html`).
10. **"Toggle backlinks in document" command doesn't exist.** Removed the sentence (`backlinks-outgoing.html`).

**P2 — misleading/stale:**
11. **Replace = Ctrl+H** is not bound (CM6 `searchKeymap` has no Ctrl+H; Ctrl+F opens a find panel that includes replace). Corrected in `keyboard-shortcuts.html` + `search.html`.
12. Removed unimplemented rows: **Paste as plain text (Ctrl+Shift+V)** and **side-by-side via Ctrl+click view-switcher** (`keyboard-shortcuts.html`); same in `editing-reading-modes.html` (paste-plain clause removed; side-by-side reframed to a manual split; **Spellcheck** softened to "browser spellchecker" per its placeholder status; "images and diagrams" → "images").
13. `index.html` palette mockup "Toggle Live Preview / Ctrl E" → "Toggle reading view / Ctrl E" (Ctrl+E toggles reading view).
14. `appearance-themes-css.html` inline title "editable title" → "title" (display-only).

**Files touched (13):** `website/index.html`, `website/docs/{advanced-syntax,properties,core-plugins,keyboard-shortcuts,search,panes-tabs-workspaces,daily-notes-templates,editing-reading-modes,appearance-themes-css,canvas,backlinks-outgoing}.html`, `website/docs/search-index.json`. **`app/**` not touched.**

## 4. App bugs filed

**None requiring a code fix.** The mismatches were the *website over-claiming*, not the app failing digest-correct behavior — so they are doc corrections, not app bugs. The W6 QA bugs (QC-1…9 / QF-1…6) were already fixed; QC-8 (foreign `.canvas` indentation reformatted on first edit) remains deferred but is not falsely claimed (see §5).

## 5. Residual risks / product-honesty notes (for the team, not website bugs)

1. **Inert core-plugin toggles.** Settings → Core plugins lists compatibility toggles for `properties`, `workspaces`, `note-composer`, `zk-prefixer`, `random`, `audio-recorder`, `slides`, `bases`, `webviewer`, `sync`, `publish` — enabling them registers no command/view (intentional per the settings-tab "honest note"). The docs no longer present them as working, but a user toggling them in-app sees no effect. Consider a "not in v1" affordance in that settings list.
2. **Canvas QC-8:** a `.canvas` not in Fable's 2-space JSON style is reindented on first edit. Content and unknown fields are preserved and it stays valid JSON Canvas 1.0, so `canvas.html`'s "reads and writes JSON Canvas 1.0 exactly, preserving fields it does not recognize" is spec-accurate (JSON indentation is not part of the spec) — left as-is.
3. **Spellcheck/Vim** are persisted-but-placeholder settings; spellcheck copy softened, Vim is not advertised on the site.
4. The native OS folder-picker (desktop/FSA) could not be driven headlessly; those paths were verified via `w7-packaging.md` + source. Downloads page's FSA "where available" wording is honest.

## 6. Post-edit verification

- **Links/anchors:** 17 pages fetched + parsed — **0 dead in-page anchors, 0 broken cross-page links, 0 links to missing anchors**. Every section-removed page (advanced-syntax, properties, panes, keyboard-shortcuts, daily-notes) has TOC ↔ headings consistent.
- **Console:** 0 errors/warnings on index, properties, advanced-syntax (checked in both light and dark).
- **Theme:** toggle flips light↔dark cleanly.
- **Docs search:** re-verified against the edited `search-index.json` — "callout" → 1 hit, "mermaid" → 0 hits (removed content gone); JSON valid (23 entries).
