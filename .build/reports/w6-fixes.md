# W6 — Fix-Wave report

**Agent:** FIX-WAVE · **Date:** 2026-07-12
**Scope:** the verified bugs in `.build/qa/bugs-compat.md` (QC-1…QC-9) and `.build/qa/bugs-flows.md` (QF-1…QF-6).
**Result:** **14 bugs fixed, 1 deferred (QC-8).** `tsc --noEmit` 0 errors · `vitest run` **434/434** (29 files, up from 415/27) · `vite build` clean (main **440.76 KB gz**, under budget). Every fixed `it.fails` lock converted to a green `it`; the whole torture-vault suite is green except the one deferred lock. Browser re-verification replayed every P0/P1 repro against the live app (port 5199) with **zero console errors**.

---

## Final verification matrix

| Bug | Sev | Status | Root-cause fix (file) | Test | Browser |
|-----|-----|--------|-----------------------|------|---------|
| **QC-3** | **P0** | ✅ fixed | data-line = body map + frontmatter offset (`md-plugins.ts`, `renderer.ts`) | torture QC-3 + `reading-checkbox.test.ts` | ✅ click → only line 11 |
| **QF-3** | P1 | ✅ fixed | callout child-state maps shifted to full-doc coords (`md-plugins.ts`) | `reading-checkbox.test.ts` | ✅ click INSIDE → only line 3 |
| **QF-4** | P1 | ✅ fixed | workspace retargets leaves on `rename`; editor flushes in-flight buffer (`workspace/index.ts`, `markdown-view.tsx`) | `rename-retarget.test.ts` | ✅ tab+state+edit follow file |
| **QF-1** | P1 | ✅ fixed | reject catastrophic regexes before compile (`evaluate.ts`) | `evaluate.test.ts` (+3) | ✅ n=42 in **2 ms** |
| **QC-1** | P1 | ✅ fixed | heading lines now run link/tag extraction (`ofm-scan.ts`) | torture QC-1a/b | ✅ via cache |
| **QC-2** | P1 | ✅ fixed | 4-space indented-code state masks its contents (`ofm-scan.ts`) | torture QC-2a/b | ✅ via cache |
| **QC-6** | P1 | ✅ fixed | tag pass skips link-consumed spans (`ofm-scan.ts`) | torture QC-6 | ✅ via cache |
| **QC-4** | P1 | ✅ fixed | legacy array = complete enabled set; omitted ⇒ disabled (`settings-store.ts`) | torture QC-4 | — (unit) |
| **QC-5** | P1 | ✅ fixed | strip leading BOM before the `---` check (`ofm-scan.ts`, `frontmatter.ts`, `renderer.ts`) | torture QC-5 | — (unit) |
| **QF-2** | P2 | ✅ fixed | case-sensitive path compare; self-match = allow (`file-explorer.tsx`) | `vault.test.ts` (+1) | (guard verified logic) |
| **QF-5** | P2 | ✅ fixed | Settings modal captures keyboard scope; palette Esc stops propagation (`settings-modal.tsx`, `suggest.tsx`) | — | ✅ Ctrl+P inert, 1 modal |
| **QF-6** | P2 | ✅ fixed | `$$…$$` parsed as one inline display-math node (`ofm-language.ts`, `live-preview.ts`) | `live-preview.test.ts` (+3) | — (unit) |
| **QC-7** | P2 | ✅ fixed | appearance.json write-conservative (only non-defaults + `theme`) (`settings-store.ts`) | torture QC-7 | — (unit) |
| **QC-9** | P2 | ✅ fixed | remember CRLF, restore on save (`line-endings.ts`, `markdown-view.tsx`) | torture QC-9 | — (unit) |
| **QC-8** | P2 | ⏸ **deferred** | see below | (it.fails lock retained) | — |

Screenshots of the three worst fixed states: `.build/qa/fixed-qc3-reading-checkbox.png`, `fixed-qf3-callout-checkbox.png`, `fixed-qf4-rename-retarget.png`.

---

## Priority 1 — QC-3 + QF-3: reading-view checkbox writes the WRONG line (shared root cause)

**Root cause.** The reading renderer feeds markdown-it `stripFrontmatter(text)`, so every task's markdown-it `token.map` is **body-relative**; `toggleTaskLine` then indexes the **full file** — off by the frontmatter line count (QC-3). Separately, the callout plugin re-tokenizes the callout body in a *child* `StateBlock` built over just the body text, so nested task maps **reset toward 0** (QF-3, `data-line="0"` instead of `3`). `toggleTaskLine`'s regex also didn't allow the `>` blockquote/callout prefix, so even a correct line wouldn't write.

**Fix (source-map, not offset patch).** The rendered checkbox's `data-line` is now the *exact* source line, built where the map is created:
- `md-plugins.ts` `taskListPlugin`: `data-line = bodyMap + env.lineOffset`.
- `md-plugins.ts` `calloutPlugin`: after the child tokenize, shift every produced token's `map` by `startLine + 1` (the header line), so nested tasks/lists carry full-document lines; nested callouts compose because each level adds its own base.
- `renderer.ts`: `renderInto` passes `lineOffset = frontmatterLineCount(markdown)` in the env; `toggleTaskInText` is an exported pure helper whose task regex now tolerates leading `>` markers and is a safe no-op on a non-task/out-of-range line (a mis-map can never corrupt an unrelated line).

**Tests.** Torture `QC-3` (frontmatter, green) + new `editor/__tests__/reading-checkbox.test.ts` (9 cases): frontmatter, callout, plain blockquote, nested list, frontmatter+callout composition, and `toggleTaskInText` write-back including the `>`-prefixed line.

**Browser evidence.** `Guide/Tasks and Lists.md` (6-line frontmatter): every checkbox's data-line points at its own task line (11,12,13…); clicking "An open task" changed **only line 11** (`- [ ] …` → `- [x] …`). Callout repro: INSIDE checkbox carried `data-line="3"`, and clicking it changed **only line 3** (`> - [ ] INSIDE`), never the top-level OUTSIDE task.

## Priority 2 — QF-4: renaming an open note orphaned its pane

**Root cause.** Leaves stored a path *string* and nothing reacted to a `rename`, so the tab kept the old title, `state.file` pointed at a dead path, and the debounced save called `getFileByPath(oldPath)` → `null` → edits silently dropped.

**Fix.** `WorkspaceService` subscribes to `vault.on('rename')` and repoints every leaf (main + sidebars) and history entry from `oldPath` → `newPath` (folder renames arrive as one event per moved descendant). `markdown-view.tsx` closes the loop for in-flight edits: on its file's rename it flushes the live buffer to the new path and stashes it (`renameContentStash`) for the remounted editor, so edits typed just before the rename land in the new file instead of vanishing.

**Tests.** `workspace/__tests__/rename-retarget.test.ts` — single-pane repoint, multi-pane same-note (both panes follow), folder rename (each descendant pane follows).

**Browser evidence.** Renamed an open, edited note: `state.file` `_qa_rename.md` → `_qa_renamed_away.md`, tab title updated, old path gone, and the typed `INFLIGHT-EDIT` was present in the **new** file.

## Priority 3 — QF-1: regex-search ReDoS froze the UI

**Root cause.** `compileRegex` only guarded syntax; a live-per-keystroke `re.test(content)` with nested unbounded quantifiers (`/(a+)+$/`) backtracks exponentially — 27 s at n=30, effectively forever at n=40.

**Fix.** `isCatastrophicRegex` conservatively rejects any group that (directly or via a nested group) contains an unbounded quantifier and is itself followed by one; `compileRegex` returns `null` (matches nothing) and logs one friendly warning per pattern. A single synchronous `re.test` can't be interrupted, so refusing the pattern is the only sound guard; over-rejection (e.g. the polynomial `(a+b)+`) is acceptable.

**Tests.** `evaluate.test.ts` (+3): `/(a+)+$/` and nested forms return in < 500 ms and match nothing; ordinary regexes still work. **Browser:** `/(a+)+$/` over `"a"×42 + "b"` returned in **2 ms**, `/ReD.S/` still matched.

## Priority 4 — scanner + settings divergences

- **QC-1** (`ofm-scan.ts`): the ATX-heading branch `continue`d before extraction. Extraction is refactored into a `scanInlineConstructs` closure called from both the heading branch and the body pass.
- **QC-2** (`ofm-scan.ts`): added an indented-code-block state (4-space/1-tab, CommonMark) at the top of the line loop; its contents are skipped, run before `maskLine` so a stray `%%` in code can't flip comment state. Mutually exclusive with the fence state.
- **QC-6** (`ofm-scan.ts`): the tag pass runs over a copy of the line with wikilink/markdown-link spans blanked, so a `#` inside `[[#Heading]]` is part of the link, never a phantom tag.
- **QC-4** (`settings-store.ts`): a legacy **array** `core-plugins.json` is the complete enabled set — start every known plugin OFF and enable exactly what the array lists; the **object** shape still merges over the version defaults.
- **QC-5** (`ofm-scan.ts`, `frontmatter.ts`, `renderer.ts`): a leading UTF-8 BOM is stripped before the `---` frontmatter check, so BOM notes' properties/tags/aliases index and Reading view doesn't render raw YAML.

All five are locked by their torture `it()` tests; QC-1/QC-2/QC-6 additionally spot-checked in-browser via `metadataCache` on a probe note.

## Remaining P2s

- **QF-2** (`file-explorer.tsx`): `commitRename` compared paths through the case-*insensitive* `getAbstractFileByPath`, swallowing case-only renames. Now compares the path case-sensitively and treats a case-insensitive self-match as the same file (allow); a match to a *different* file is reported as a collision. Locked by a vault case-only-rename capability test.
- **QF-5** (`settings-modal.tsx`, `suggest.tsx`): the Settings modal now captures the keyboard scope (`pushKeyboardScope`) so global hotkeys like `Ctrl+P` are suppressed under it, and the suggest modal's `Esc` stops propagation so it can't tear down an underlying modal. **Browser:** Ctrl+P over Settings opened nothing (1 modal); Esc closed only Settings.
- **QF-6** (`ofm-language.ts`, `live-preview.ts`): the inline-math lezer rule now parses `$$…$$` on one line as a single display-math node (mid-line / in a list item), and the Live-Preview widget strips both `$$` delimiters and renders display mode — no stray `$`.
- **QC-7** (`settings-store.ts`): `updateAppearance` now persists like `app.json` — only `theme` plus non-default values, preserving unknown keys — instead of dumping the whole internal object (empty-string fonts, Fable-only keys).
- **QC-9** (`line-endings.ts`, `markdown-view.tsx`): CM6's `Text` is LF-only, so `doc.toString()` always returns LF (a `lineSeparator` facet only affects new inserts). The editor now remembers a consistently-CRLF file's ending and reapplies it on save, so untouched lines stay byte-identical.

---

## Deferred

### QC-8 — foreign-formatted `.canvas` reformatted on first edit (P2)

**Deferred — genuinely structural, and UNVERIFIED in the digests.** A byte-conservative canvas writer must carry the source's indentation across serialization. The obvious implementations both break the codebase's canvas model:
- A `Symbol`-keyed indent on the parsed object does not survive the deep **clones** the canvas editor performs for every immutable update / undo-redo step, so a clone serializes with a different indent than its original — this regressed **4 existing green tests** (`board.test.ts` clone-identity, `canvas-format` round-trip + empty-input, `UndoStack cloneCanvas`), all of which encode that `serializeCanvas` is deterministic 2-space.
- Threading the indent through every clone / immutable-update path is a structural change to canvas editing, disproportionate to a P2 whose premise (the indent style of real Obsidian canvases) is explicitly flagged **UNVERIFIED** in `.build/qa/bugs-compat.md`.

`serializeCanvas` therefore stays deterministic 2-space; the `it.fails('QC-8…')` lock is retained as the standing marker. Revisit if/when a canvas persistence layer that keeps a raw-text handle lands.

---

## Test totals

- **Before:** 415 tests / 27 files. **After:** 434 tests / 29 files (`tsc` 0, `build` clean).
- **New files:** `editor/__tests__/reading-checkbox.test.ts` (9), `workspace/__tests__/rename-retarget.test.ts` (3).
- **Added to existing:** `evaluate.test.ts` +3 (QF-1), `live-preview.test.ts` +3 (QF-6), `vault.test.ts` +1 (QF-2).
- **Torture-vault:** 10 `it.fails` locks (QC-1a/1b, QC-2a/2b, QC-3, QC-4, QC-5, QC-6, QC-7, QC-9) converted to green `it`; QC-4/QC-5/QC-7/QC-3 evidence tests updated to assert corrected behavior; only QC-8's lock remains.
